'use server';

import { cookies } from 'next/headers';
import { redirect, unstable_rethrow } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import {
  participantSessionCookie,
  readParticipantSession,
} from '@/lib/auth/participant-session';
import type { AppLocale } from '@/lib/i18n/brand';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import {
  getWakeupNotification,
  type WakeupNotificationEvent,
} from '@/lib/wakeup/notifications';

const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const WAKEUP_ROLES = ['caller', 'receiver', 'both'] as const;
const CONTACT_METHODS = ['phone_call', 'whatsapp', 'in_person_room'] as const;
const MATCH_STATUSES = [
  'waiting',
  'suggested',
  'awaiting_consent',
  'active',
  'paused',
  'completed',
  'cancelled',
] as const;
const CALL_STATUSES = ['pending', 'called', 'answered', 'no_answer', 'completed'] as const;
const LOCALES: AppLocale[] = ['en', 'bn', 'ar'];
const OPEN_MATCH_STATUSES = [
  'waiting',
  'suggested',
  'awaiting_consent',
  'active',
  'paused',
] as const;

export type ParticipantActionError =
  | 'invalidInput'
  | 'preferences'
  | 'availability'
  | 'withdraw'
  | 'notification'
  | 'callStatus';

export interface ParticipantActionState {
  ok: boolean;
  error?: ParticipantActionError;
}

function getLocale(formData: FormData): AppLocale {
  const rawLocale = String(formData.get('locale') ?? '');
  return LOCALES.includes(rawLocale as AppLocale) ? (rawLocale as AppLocale) : 'en';
}

async function getParticipantId(locale: AppLocale) {
  let registrationId: string | null = null;
  try {
    const cookieStore = await cookies();
    registrationId = readParticipantSession(
      cookieStore.get(participantSessionCookie.name)?.value
    );
  } catch (error) {
    unstable_rethrow(error);
    console.error('Unable to verify participant action session:', error);
  }
  if (!registrationId) redirect(`/${locale}/dashboard/login`);
  return registrationId;
}

async function runParticipantAction(
  description: string,
  error: ParticipantActionError,
  action: () => Promise<ParticipantActionState>
): Promise<ParticipantActionState> {
  try {
    return await action();
  } catch (actionError) {
    unstable_rethrow(actionError);
    console.error(`Unable to ${description}:`, actionError);
    return { ok: false, error };
  }
}

function revalidateDashboard(locale: AppLocale) {
  revalidatePath(`/${locale}/dashboard`);
}

function formatRoomLocation(
  locale: AppLocale,
  block: string,
  floor: number,
  room: string
) {
  if (locale === 'bn') return `ব্লক ${block} • ফ্লোর ${floor} • রুম ${room}`;
  if (locale === 'ar') return `المبنى ${block} • الطابق ${floor} • الغرفة ${room}`;
  return `Block ${block} • Floor ${floor} • Room ${room}`;
}

function roomConsentPendingLabel(locale: AppLocale) {
  if (locale === 'bn') return 'রুমের বাসিন্দাদের সম্মতি যাচাইয়ের পর';
  if (locale === 'ar') return 'بعد التحقق من موافقة شاغلي الغرفة';
  return 'after room-occupant consent is verified';
}

async function createParticipantWakeupNotifications(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  registrationIds: string[],
  event: WakeupNotificationEvent,
  location?: { block: string; floor: number; room: string } | 'pending'
) {
  const uniqueIds = [...new Set(registrationIds)];
  if (!uniqueIds.length) return;

  const { data: recipients, error: recipientError } = await supabase
    .from('registrations')
    .select('id, preferred_locale')
    .in('id', uniqueIds);
  if (recipientError) {
    console.error('Unable to load in-person Wake-Up notification recipients:', {
      code: recipientError.code,
      message: recipientError.message,
    });
    throw new Error('Unable to notify participants about the Wake-Up update.');
  }

  const notifications = (recipients ?? []).map((recipient) => {
    const locale = LOCALES.includes(recipient.preferred_locale as AppLocale)
      ? (recipient.preferred_locale as AppLocale)
      : 'en';
    const locationLabel =
      location === 'pending'
        ? roomConsentPendingLabel(locale)
        : location
          ? formatRoomLocation(
              locale,
              location.block,
              location.floor,
              location.room
            )
          : null;
    const notificationValues: Record<string, string> = locationLabel
      ? { location: locationLabel }
      : {};
    const notification = getWakeupNotification(
      locale,
      event,
      undefined,
      notificationValues
    );
    return {
      registration_id: recipient.id,
      title: notification.title,
      message: notification.message,
      type: notification.type,
    };
  });
  if (!notifications.length) return;

  const { error } = await supabase.from('participant_notifications').insert(notifications);
  if (error) {
    console.error('Unable to create in-person Wake-Up notifications:', {
      code: error.code,
      message: error.message,
    });
    throw new Error('Unable to notify participants about the Wake-Up update.');
  }
}

export async function updateParticipantPreferences(
  _previousState: ParticipantActionState,
  formData: FormData
): Promise<ParticipantActionState> {
  return runParticipantAction(
    'save participant wake-up preferences',
    'preferences',
    () => saveParticipantPreferences(formData)
  );
}

async function saveParticipantPreferences(
  formData: FormData
): Promise<ParticipantActionState> {
  const locale = getLocale(formData);
  const registrationId = await getParticipantId(locale);
  const preference = String(formData.get('participationPreference') ?? '');
  const wakeupTime = String(formData.get('preferredWakeupTime') ?? '');
  const contactMethod = String(formData.get('preferredContactMethod') ?? '');
  const hallId = String(formData.get('hallId') ?? '');
  const hallBlock = String(formData.get('hallBlock') ?? '').trim().toUpperCase();
  const floorValue = String(formData.get('floorNumber') ?? '');
  const floorNumber = Number(floorValue);
  const roomNumber = String(formData.get('roomNumber') ?? '').trim();
  const canWakeInPerson = formData.get('canWakeInPerson') === 'on';

  if (
    !WAKEUP_ROLES.includes(preference as (typeof WAKEUP_ROLES)[number]) ||
    !CONTACT_METHODS.includes(contactMethod as (typeof CONTACT_METHODS)[number]) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(wakeupTime) ||
    !UUID_PATTERN.test(hallId) ||
    !['A', 'B', 'C'].includes(hallBlock) ||
    !Number.isInteger(floorNumber) ||
    floorNumber < 1 ||
    floorNumber > 25 ||
    !roomNumber ||
    roomNumber.length > 20
  ) {
    return { ok: false, error: 'invalidInput' };
  }

  const supabase = createSupabaseAdminClient();
  const { data: hall, error: hallError } = await supabase
    .from('halls')
    .select('id')
    .eq('id', hallId)
    .eq('is_active', true)
    .eq('location_kind', 'residential_hall')
    .in('code', ['YKSG-1', 'YKSG-2', 'YKSG-3'])
    .maybeSingle();

  if (hallError) {
    console.error('Unable to verify participant residential hall:', {
      code: hallError.code,
      message: hallError.message,
    });
    return { ok: false, error: 'preferences' };
  }
  if (!hall) return { ok: false, error: 'invalidInput' };

  // The RPC upserts by registration_id and synchronizes match and legacy registration state atomically.
  const { error } = await supabase.rpc('update_participant_wakeup_preferences_with_location', {
    p_registration_id: registrationId,
    p_hall_id: hallId,
    p_preference: preference,
    p_wakeup_time: `${wakeupTime}:00`,
    p_contact_method: contactMethod,
    p_hall_block: hallBlock,
    p_floor_number: floorNumber,
    p_room_number: roomNumber,
    p_can_wake_in_person: canWakeInPerson || contactMethod === 'in_person_room',
  });

  if (error) {
    console.error('Unable to update participant wake-up preferences:', {
      code: error.code,
      message: error.message,
    });
    return { ok: false, error: 'preferences' };
  }

  if (
    contactMethod !== 'in_person_room' ||
    (preference !== 'receiver' && preference !== 'both')
  ) {
    revalidateDashboard(locale);
    return { ok: true };
  }

  const { data: registration, error: registrationError } = await supabase
    .from('registrations')
    .select('hall_id, hall_block, floor_number, room_number')
    .eq('id', registrationId)
    .maybeSingle();
  if (registrationError || !registration) {
    console.error('Unable to load participant location for in-person reassignment:', {
      code: registrationError?.code,
      message: registrationError?.message,
    });
    return { ok: false, error: 'preferences' };
  }

  const { data: receiverOpenMatches, error: currentMatchError } = await supabase
    .from('buddy_matches')
    .select(
      'id, caller_registration_id, receiver_registration_id, hall_id, status, caller_consented, receiver_consented, approved_by'
    )
    .eq('receiver_registration_id', registrationId)
    .in('status', [...OPEN_MATCH_STATUSES])
    .order('created_at', { ascending: false });
  if (currentMatchError) {
    console.error('Unable to load participant active Wake-Up match:', {
      code: currentMatchError.code,
      message: currentMatchError.message,
    });
    return { ok: false, error: 'preferences' };
  }
  const approvedCurrentMatches = (receiverOpenMatches ?? []).filter(
    (match) =>
      match.status === 'active' &&
      match.caller_consented &&
      match.receiver_consented &&
      match.approved_by
  );
  const currentCallerIds = [
    ...new Set(approvedCurrentMatches.map((match) => match.caller_registration_id)),
  ];
  const { data: currentCallerPreferences, error: currentCallerPreferenceError } =
    currentCallerIds.length
      ? await supabase
          .from('participant_wakeup_preferences')
          .select(
            'registration_id, can_wake_in_person, preferred_contact_method'
          )
          .in('registration_id', currentCallerIds)
      : { data: [], error: null };
  if (currentCallerPreferenceError) {
    console.error('Unable to verify current caller in-person capability:', {
      code: currentCallerPreferenceError.code,
      message: currentCallerPreferenceError.message,
    });
    return { ok: false, error: 'preferences' };
  }

  const currentCallerPreferenceById = new Map(
    (currentCallerPreferences ?? []).map((item) => [item.registration_id, item])
  );
  const compatibleCurrentMatch = approvedCurrentMatches.find((match) => {
    const callerPreference = currentCallerPreferenceById.get(
      match.caller_registration_id
    );
    return (
      callerPreference?.can_wake_in_person ||
      callerPreference?.preferred_contact_method === 'in_person_room'
    );
  });

  if (compatibleCurrentMatch) {
    const redundantMatches = (receiverOpenMatches ?? []).filter(
      (match) => match.id !== compatibleCurrentMatch.id
    );
    const redundantCallerIds = [
      ...new Set(redundantMatches.map((match) => match.caller_registration_id)),
    ];
    if (redundantMatches.length) {
      const { error: closeRedundantError } = await supabase
        .from('buddy_matches')
        .update({
          status: 'cancelled',
          approved_by: null,
          caller_consented: false,
          receiver_consented: false,
          cancellation_reason: 'reassigned_for_in_person_knock',
        })
        .in(
          'id',
          redundantMatches.map((match) => match.id)
        );
      if (closeRedundantError) {
        console.error('Unable to close redundant Wake-Up matches:', {
          code: closeRedundantError.code,
          message: closeRedundantError.message,
        });
        return { ok: false, error: 'preferences' };
      }
    }

    const { data: roomConsent, error: roomConsentError } = await supabase
      .from('room_consents')
      .select('knocking_allowed')
      .eq('hall_id', registration.hall_id)
      .eq('room_number', roomNumber)
      .maybeSingle();
    if (roomConsentError) {
      console.error('Unable to verify room occupant consent before notifying caller:', {
        code: roomConsentError.code,
        message: roomConsentError.message,
      });
      return { ok: false, error: 'preferences' };
    }
    await createParticipantWakeupNotifications(
      supabase,
      [compatibleCurrentMatch.caller_registration_id],
      'inPersonPreferenceChanged',
      roomConsent?.knocking_allowed
        ? {
            block: hallBlock,
            floor: floorNumber,
            room: roomNumber,
          }
        : 'pending'
    );
    if (redundantCallerIds.length) {
      await createParticipantWakeupNotifications(
        supabase,
        redundantCallerIds,
        'inPersonMatchEnded'
      );
    }
    redirect(`/${locale}/dashboard?section=preferences&notice=in_person_kept`);
  }
  const previousCallerIds = [
    ...new Set((receiverOpenMatches ?? []).map((match) => match.caller_registration_id)),
  ];

  const { data: candidateRegistrations, error: candidateRegistrationError } =
    await supabase
      .from('registrations')
      .select(
        'id, hall_id, hall_block, floor_number, status, wakeup_consent, wakeup_preference'
      )
      .eq('hall_id', registration.hall_id)
      .eq('wakeup_consent', true)
      .in('status', ['pending', 'active'])
      .neq('id', registrationId);
  if (candidateRegistrationError) {
    console.error('Unable to load in-person caller candidates:', {
      code: candidateRegistrationError.code,
      message: candidateRegistrationError.message,
    });
    return { ok: false, error: 'preferences' };
  }

  const candidateIds = (candidateRegistrations ?? []).map((candidate) => candidate.id);
  const [
    { data: candidatePreferences, error: candidatePreferenceError },
    { data: candidateRequests, error: candidateRequestError },
    { data: openMatches, error: openMatchError },
  ] = candidateIds.length
    ? await Promise.all([
        supabase
          .from('participant_wakeup_preferences')
          .select(
            'registration_id, participation_preference, preferred_contact_method, can_wake_in_person, availability_status, max_assignees'
          )
          .in('registration_id', candidateIds),
        supabase
          .from('wakeup_requests')
          .select('registration_id, consent_granted, status')
          .in('registration_id', candidateIds),
        supabase
          .from('buddy_matches')
          .select('id, caller_registration_id, receiver_registration_id, status')
          .eq('hall_id', registration.hall_id)
          .in('status', [...OPEN_MATCH_STATUSES]),
      ])
    : [
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
      ];
  if (candidatePreferenceError || candidateRequestError || openMatchError) {
    const queryError =
      candidatePreferenceError ?? candidateRequestError ?? openMatchError;
    console.error('Unable to check in-person caller eligibility:', {
      code: queryError?.code,
      message: queryError?.message,
    });
    return { ok: false, error: 'preferences' };
  }

  const candidatePreferenceById = new Map(
    (candidatePreferences ?? []).map((candidate) => [
      candidate.registration_id,
      candidate,
    ])
  );
  const activeRequestIds = new Set(
    (candidateRequests ?? [])
      .filter((request) => request.consent_granted && request.status === 'active')
      .map((request) => request.registration_id)
  );
  const otherParticipantsPairs = new Set(
    (openMatches ?? [])
      .filter((match) => match.receiver_registration_id !== registrationId)
      .map((match) =>
        [match.caller_registration_id, match.receiver_registration_id].sort().join(':')
      )
  );
  const assignedCountByCaller = new Map<string, number>();
  for (const match of openMatches ?? []) {
    if (match.receiver_registration_id === registrationId) continue;
    assignedCountByCaller.set(
      match.caller_registration_id,
      (assignedCountByCaller.get(match.caller_registration_id) ?? 0) + 1
    );
  }

  const candidates = (candidateRegistrations ?? [])
    .map((candidate) => {
      const candidatePreference = candidatePreferenceById.get(candidate.id);
      if (
        !candidatePreference ||
        !activeRequestIds.has(candidate.id) ||
        candidatePreference.availability_status !== 'active' ||
        !['caller', 'both'].includes(candidatePreference.participation_preference) ||
        !candidatePreference.can_wake_in_person ||
        (assignedCountByCaller.get(candidate.id) ?? 0) >=
          candidatePreference.max_assignees ||
        otherParticipantsPairs.has([candidate.id, registrationId].sort().join(':'))
      ) {
        return null;
      }
      const locationRank =
        candidate.hall_block === hallBlock &&
        candidate.floor_number === floorNumber
          ? 0
          : candidate.hall_block === hallBlock
            ? 1
            : 2;
      return { registration: candidate, preference: candidatePreference, locationRank };
    })
    .filter(
      (candidate): candidate is NonNullable<typeof candidate> => candidate !== null
    )
    .sort(
      (left, right) =>
        left.locationRank - right.locationRank ||
        (assignedCountByCaller.get(left.registration.id) ?? 0) -
          (assignedCountByCaller.get(right.registration.id) ?? 0) ||
        left.registration.id.localeCompare(right.registration.id)
    );
  const selectedCaller = candidates[0] ?? null;

  if ((receiverOpenMatches ?? []).length) {
    const { error: cancelError } = await supabase
      .from('buddy_matches')
      .update({
        status: 'cancelled',
        approved_by: null,
        caller_consented: false,
        receiver_consented: false,
        cancellation_reason: 'reassigned_for_in_person_knock',
      })
      .in(
        'id',
        (receiverOpenMatches ?? []).map((match) => match.id)
      );
    if (cancelError) {
      console.error('Unable to close incompatible Wake-Up match:', {
        code: cancelError?.code,
        message: cancelError?.message,
      });
      return { ok: false, error: 'preferences' };
    }
  }

  if (selectedCaller) {
    const { error: insertMatchError } = await supabase.from('buddy_matches').insert({
      caller_registration_id: selectedCaller.registration.id,
      receiver_registration_id: registrationId,
      seeker_registration_id: registrationId,
      hall_id: registration.hall_id,
      scheduled_time: wakeupTime,
      caller_consented: false,
      receiver_consented: false,
      caller_consent: false,
      seeker_consent: false,
      status: 'suggested',
      assigned_by: null,
    });
    if (insertMatchError) {
      console.error('Unable to create in-person Wake-Up match suggestion:', {
        code: insertMatchError.code,
        message: insertMatchError.message,
      });
      return { ok: false, error: 'preferences' };
    }

    const { error: resolvePriorityError } = await supabase
      .from('buddy_change_requests')
      .update({ status: 'resolved' })
      .eq('registration_id', registrationId)
      .eq('reason', 'Requires in-person room knock buddy')
      .eq('status', 'pending');
    if (resolvePriorityError) {
      console.error('Unable to close an existing priority in-person buddy request:', {
        code: resolvePriorityError.code,
        message: resolvePriorityError.message,
      });
      return { ok: false, error: 'preferences' };
    }

    await createParticipantWakeupNotifications(
      supabase,
      [registrationId, selectedCaller.registration.id],
      'inPersonMatchSuggested'
    );
    if (previousCallerIds.length) {
      await createParticipantWakeupNotifications(
        supabase,
        previousCallerIds,
        'inPersonMatchEnded'
      );
    }
    redirect(`/${locale}/dashboard?section=preferences&notice=in_person_reassigned`);
  }

  const requestReason = 'Requires in-person room knock buddy';
  const { data: existingPriorityRequest, error: priorityRequestError } = await supabase
    .from('buddy_change_requests')
    .select('id')
    .eq('registration_id', registrationId)
    .eq('hall_id', registration.hall_id)
    .eq('reason', requestReason)
    .eq('status', 'pending')
    .limit(1)
    .maybeSingle();
  if (priorityRequestError) {
    console.error('Unable to check existing in-person buddy request:', {
      code: priorityRequestError.code,
      message: priorityRequestError.message,
    });
    return { ok: false, error: 'preferences' };
  }
  const createdPriorityRequest = !existingPriorityRequest;
  if (createdPriorityRequest) {
    const { error: requestInsertError } = await supabase
      .from('buddy_change_requests')
      .insert({
        registration_id: registrationId,
        match_id: receiverOpenMatches?.[0]?.id ?? null,
        hall_id: registration.hall_id,
        reason: requestReason,
        priority: 'high',
      });
    if (requestInsertError) {
      console.error('Unable to create priority in-person buddy request:', {
        code: requestInsertError.code,
        message: requestInsertError.message,
      });
      throw new Error('Unable to create a priority in-person buddy request.');
    }
  }
  if (createdPriorityRequest) {
    await createParticipantWakeupNotifications(
      supabase,
      [registrationId],
      'inPersonRequestQueued'
    );
  }
  if (previousCallerIds.length) {
    await createParticipantWakeupNotifications(
      supabase,
      previousCallerIds,
      'inPersonMatchEnded'
    );
  }
  redirect(`/${locale}/dashboard?section=preferences&notice=in_person_queued`);
}

export async function setParticipantAvailability(
  _previousState: ParticipantActionState,
  formData: FormData
): Promise<ParticipantActionState> {
  return runParticipantAction('update participant availability', 'availability', async () => {
    const locale = getLocale(formData);
    const registrationId = await getParticipantId(locale);
    const availability = String(formData.get('availability') ?? '');
    if (availability !== 'active' && availability !== 'paused') {
      return { ok: false, error: 'invalidInput' };
    }

    const supabase = createSupabaseAdminClient();
    const { error } = await supabase.rpc('set_participant_wakeup_availability', {
      p_registration_id: registrationId,
      p_availability: availability,
    });
    if (error) {
      console.error('Unable to update participant availability:', {
        code: error.code,
        message: error.message,
      });
      return { ok: false, error: 'availability' };
    }

    revalidateDashboard(locale);
    return { ok: true };
  });
}

export async function withdrawParticipantWakeup(
  _previousState: ParticipantActionState,
  formData: FormData
): Promise<ParticipantActionState> {
  return runParticipantAction('withdraw participant Wake-Up participation', 'withdraw', async () => {
    const locale = getLocale(formData);
    const registrationId = await getParticipantId(locale);
    const supabase = createSupabaseAdminClient();
    const { error } = await supabase.rpc('withdraw_participant_wakeup', {
      p_registration_id: registrationId,
    });

    if (error) {
      console.error('Unable to withdraw participant from wake-up coordination:', {
        code: error.code,
        message: error.message,
      });
      return { ok: false, error: 'withdraw' };
    }

    revalidateDashboard(locale);
    return { ok: true };
  });
}

export async function markParticipantNotificationRead(
  _previousState: ParticipantActionState,
  formData: FormData
): Promise<ParticipantActionState> {
  return runParticipantAction('mark participant notification as read', 'notification', async () => {
    const locale = getLocale(formData);
    const registrationId = await getParticipantId(locale);
    const notificationId = String(formData.get('notificationId') ?? '');
    if (!UUID_PATTERN.test(notificationId)) {
      return { ok: false, error: 'invalidInput' };
    }

    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from('participant_notifications')
      .update({ is_read: true })
      .eq('id', notificationId)
      .eq('registration_id', registrationId)
      .select('id')
      .maybeSingle();

    if (error || !data) {
      if (error) {
        console.error('Unable to mark participant notification as read:', {
          code: error.code,
          message: error.message,
        });
      }
      return { ok: false, error: 'notification' };
    }

    revalidateDashboard(locale);
    return { ok: true };
  });
}

function getDhakaDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: 'year' | 'month' | 'day') =>
    parts.find((value) => value.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export async function updateDailyCallStatus(
  _previousState: ParticipantActionState,
  formData: FormData
): Promise<ParticipantActionState> {
  return runParticipantAction('update daily Wake-Up call status', 'callStatus', async () => {
    const locale = getLocale(formData);
    const registrationId = await getParticipantId(locale);
    const matchId = String(formData.get('matchId') ?? '');
    const callStatus = String(formData.get('callStatus') ?? '');

    if (
      !UUID_PATTERN.test(matchId) ||
      !CALL_STATUSES.includes(callStatus as (typeof CALL_STATUSES)[number])
    ) {
      return { ok: false, error: 'invalidInput' };
    }

    const supabase = createSupabaseAdminClient();
    const { data: match, error: matchError } = await supabase
      .from('buddy_matches')
      .select('caller_registration_id, status, caller_consented, receiver_consented, approved_by')
      .eq('id', matchId)
      .maybeSingle();

    if (matchError) {
      console.error('Unable to verify call status match ownership:', {
        code: matchError.code,
        message: matchError.message,
      });
      return { ok: false, error: 'callStatus' };
    }
    if (
      !match ||
      match.caller_registration_id !== registrationId ||
      match.status !== 'active' ||
      !match.caller_consented ||
      !match.receiver_consented ||
      !match.approved_by
    ) {
      return { ok: false, error: 'invalidInput' };
    }

    const { error } = await supabase.from('daily_wakeup_logs').upsert(
      {
        match_id: matchId,
        schedule_date: getDhakaDate(),
        call_status: callStatus,
      },
      { onConflict: 'match_id,schedule_date' }
    );

    if (error) {
      console.error('Unable to save daily Wake-Up call status:', {
        code: error.code,
        message: error.message,
      });
      return { ok: false, error: 'callStatus' };
    }

    revalidateDashboard(locale);
    return { ok: true };
  });
}

export async function requestParticipantBuddyChange(formData: FormData) {
  const locale = getLocale(formData);
  const registrationId = await getParticipantId(locale);
  const matchId = String(formData.get('matchId') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();

  if (!UUID_PATTERN.test(matchId) || reason.length < 3 || reason.length > 2000) {
    return { ok: false as const, error: 'invalid_request' as const };
  }

  try {
  const supabase = createSupabaseAdminClient();
  const { data: match, error: matchError } = await supabase
    .from('buddy_matches')
    .select('caller_registration_id, receiver_registration_id, status')
    .eq('id', matchId)
    .maybeSingle();

  if (matchError) {
    console.error('Unable to verify buddy-change request ownership:', {
      code: matchError.code,
      message: matchError.message,
    });
    return { ok: false as const, error: 'server_error' as const };
  }
  if (
    !match ||
    (match.caller_registration_id !== registrationId &&
      match.receiver_registration_id !== registrationId) ||
    !MATCH_STATUSES.includes(match.status as (typeof MATCH_STATUSES)[number]) ||
    match.status === 'cancelled' ||
    match.status === 'completed'
  ) {
    return { ok: false as const, error: 'invalid_request' as const };
  }

  const { data: existingRequest, error: existingError } = await supabase
    .from('buddy_change_requests')
    .select('id')
    .eq('registration_id', registrationId)
    .eq('match_id', matchId)
    .eq('status', 'pending')
    .maybeSingle();

  if (existingError) {
    console.error('Unable to check pending buddy-change requests:', {
      code: existingError.code,
      message: existingError.message,
    });
    return { ok: false as const, error: 'server_error' as const };
  }
  if (existingRequest) return { ok: false as const, error: 'already_pending' as const };

  const { error } = await supabase.from('buddy_change_requests').insert({
    registration_id: registrationId,
    match_id: matchId,
    reason,
  });
  if (error) {
    console.error('Unable to save buddy-change request:', {
      code: error.code,
      message: error.message,
    });
    return { ok: false as const, error: 'server_error' as const };
  }

  revalidateDashboard(locale);
  return { ok: true as const };
  } catch (error) {
    unstable_rethrow(error);
    console.error('Unable to complete buddy-change request:', error);
    return { ok: false as const, error: 'server_error' as const };
  }
}
