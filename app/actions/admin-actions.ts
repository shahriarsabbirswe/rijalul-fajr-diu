'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  assertAdminCanAccessHall,
  requireAdminRole,
  recordAuditLog,
} from '@/lib/permissions/rbac';
import {
  RESIDENTIAL_HALL_CODES,
  isDiuLocationCode,
} from '@/lib/i18n/locations';
import type { AppLocale } from '@/lib/i18n/brand';
import {
  getWakeupNotification,
  type WakeupNotificationEvent,
} from '@/lib/wakeup/notifications';

const OPEN_MATCH_STATUSES = [
  'waiting',
  'suggested',
  'awaiting_consent',
  'active',
  'paused',
] as const;
const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function isAppLocale(value: string): value is AppLocale {
  return value === 'en' || value === 'bn' || value === 'ar';
}

function toMinutes(value: string | null) {
  if (!value) return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function timeDistance(left: number, right: number) {
  const distance = Math.abs(left - right);
  return Math.min(distance, 1440 - distance);
}

function matchPairKey(leftId: string, rightId: string) {
  return [leftId, rightId].sort().join(':');
}

async function notifyWakeupParticipants(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  registrationIds: string[],
  event: WakeupNotificationEvent,
  statusLabel?: string
) {
  const uniqueIds = [...new Set(registrationIds)];
  if (uniqueIds.length === 0) return;

  const { data: participants, error: participantError } = await supabase
    .from('registrations')
    .select('id, preferred_locale')
    .in('id', uniqueIds);

  if (participantError) {
    throw new Error(`Unable to load notification recipients: ${participantError.message}`);
  }

  const notifications = (participants ?? []).map((participant) => {
    const locale = isAppLocale(participant.preferred_locale)
      ? participant.preferred_locale
      : 'en';
    const notification = getWakeupNotification(locale, event, statusLabel);
    return {
      registration_id: participant.id,
      title: notification.title,
      message: notification.message,
      type: notification.type,
    };
  });

  if (notifications.length === 0) return;
  const { error } = await supabase
    .from('participant_notifications')
    .insert(notifications);
  if (error) {
    console.error('Unable to create Wake-Up Buddy notifications:', {
      code: error.code,
      message: error.message,
    });
    throw new Error('The operation succeeded, but participant notifications could not be created.');
  }
}

async function getMatchForAdmin(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  matchId: string
) {
  const { data: match, error } = await supabase
    .from('buddy_matches')
    .select(
      'id, caller_registration_id, receiver_registration_id, hall_id, status, caller_consented, receiver_consented'
    )
    .eq('id', matchId)
    .maybeSingle();

  if (error) throw new Error(`Unable to load buddy match: ${error.message}`);
  if (!match) throw new Error('The selected buddy match no longer exists.');
  if (!match.hall_id) throw new Error('The buddy match has no assigned location.');
  return match;
}

export async function signOutAdmin() {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut();

  if (error) {
    throw new Error(error.message);
  }

  redirect('/admin/login');
}

export async function upsertPrayerTimetable(formData: FormData) {
  const admin = await requireAdminRole(['super_admin', 'diu_wide_coordinator', 'coordinator', 'hall_coordinator', 'central_mosque_coordinator']);
  const supabase = await createSupabaseServerClient();

  const locationCode = String(formData.get('locationCode') || '').trim();
  if (!isDiuLocationCode(locationCode)) {
    throw new Error('Select one of the supported DIU locations.');
  }

  const { data: location, error: locationError } = await supabase
    .from('halls')
    .select('id, code')
    .eq('code', locationCode)
    .eq('is_active', true)
    .maybeSingle();

  if (locationError) {
    throw new Error(locationError.message);
  }
  if (!location) {
    throw new Error('The selected location is unavailable.');
  }

  const fajrStartTime = String(formData.get('fajrStartTime') || '') || null;
  const fajrJamaatTime = String(formData.get('fajrJamaatTime') || '') || null;
  const zuhrTime = String(formData.get('zuhrTime') || '') || null;
  const asrTime = String(formData.get('asrTime') || '') || null;
  const maghribNoteEn = String(formData.get('maghribNoteEn') || '') || null;
  const maghribNoteBn = String(formData.get('maghribNoteBn') || '') || null;
  const maghribNoteAr = String(formData.get('maghribNoteAr') || '') || null;
  const ishaTime = String(formData.get('ishaTime') || '') || null;
  const verificationStatus =
    formData.get('verificationStatus') === 'verified' ? 'verified' : 'unverified';

  const { error } = await supabase.from('prayer_times').upsert(
    {
      hall_id: location.id,
      fajr_start_time: fajrStartTime,
      fajr_jamaat_time: fajrJamaatTime,
      zuhr_time: zuhrTime,
      asr_time: asrTime,
      maghrib_note_en: maghribNoteEn,
      maghrib_note_bn: maghribNoteBn,
      maghrib_note_ar: maghribNoteAr,
      isha_time: ishaTime,
      verification_status: verificationStatus,
      updated_by: admin.userId,
    },
    { onConflict: 'hall_id' }
  );

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath('/[locale]', 'page');
  revalidatePath('/en');
  revalidatePath('/bn');
  revalidatePath('/ar');
  revalidatePath('/admin/dashboard');

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action: 'UPDATE_PRAYER_TIMES',
    targetTable: 'prayer_times',
    metadata: { locationCode, verificationStatus, fajrJamaatTime },
  });
}

export async function upsertRoomConsent(formData: FormData) {
  const admin = await requireAdminRole(['super_admin', 'diu_wide_coordinator', 'coordinator', 'hall_coordinator', 'wakeup_coordinator']);
  const supabase = await createSupabaseServerClient();

  const hallId = String(formData.get('hallId') || '').trim();
  const roomNumber = String(formData.get('roomNumber') || '').trim();
  const parseInteger = (field: string, minimum: number, maximum: number) => {
    const raw = formData.get(field);
    if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
      throw new Error(`Provide a valid value for ${field}.`);
    }

    const value = Number(raw);
    if (!Number.isInteger(value) || value < minimum || value > maximum) {
      throw new Error(`The value for ${field} is outside the allowed range.`);
    }
    return value;
  };
  const floorNumber = parseInteger('floorNumber', 1, 25);
  const totalOccupants = parseInteger('totalOccupants', 1, 12);
  const consentedOccupants = parseInteger('consentedOccupants', 0, totalOccupants);
  const objectionCount = parseInteger('objectionCount', 0, totalOccupants);

  if (!hallId || !roomNumber || roomNumber.length > 20) {
    throw new Error('Provide an active location and a valid room number.');
  }

  const { data: activeHall, error: hallError } = await supabase
    .from('halls')
    .select('id')
    .eq('id', hallId)
    .in('code', [...RESIDENTIAL_HALL_CODES])
    .eq('location_kind', 'residential_hall')
    .eq('is_active', true)
    .maybeSingle();

  if (hallError) {
    throw new Error(hallError.message);
  }
  if (!activeHall) {
    throw new Error('The selected location is unavailable.');
  }

  const { error } = await supabase.from('room_consents').upsert(
    {
      hall_id: hallId,
      room_number: roomNumber,
      floor_number: floorNumber,
      total_occupants: totalOccupants,
      consented_occupants: consentedOccupants,
      objection_count: objectionCount,
      verified_by: admin.userId,
      last_verified_at: new Date().toISOString(),
    },
    { onConflict: 'hall_id,room_number' }
  );

  if (error) {
    throw new Error(error.message);
  }

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action: 'UPSERT_ROOM_CONSENT',
    targetTable: 'room_consents',
    metadata: { roomNumber, consentedOccupants, totalOccupants, objectionCount },
  });

  revalidatePath('/admin/dashboard');
}

export async function createBuddyMatch(formData: FormData) {
  const admin = await requireAdminRole([
    'super_admin',
    'diu_wide_coordinator',
    'coordinator',
    'hall_coordinator',
    'wakeup_coordinator',
  ]);
  const supabase = await createSupabaseServerClient();
  const callerRegistrationId = String(formData.get('callerRegistrationId') ?? '');
  const receiverRegistrationId = String(formData.get('receiverRegistrationId') ?? '');

  if (
    !UUID_PATTERN.test(callerRegistrationId) ||
    !UUID_PATTERN.test(receiverRegistrationId) ||
    callerRegistrationId === receiverRegistrationId
  ) {
    throw new Error('Select two different eligible participants.');
  }

  const participantIds = [callerRegistrationId, receiverRegistrationId];
  const [
    { data: registrations, error: registrationError },
    { data: preferences, error: preferenceError },
    { data: requests, error: requestError },
  ] = await Promise.all([
    supabase
      .from('registrations')
      .select('id, hall_id, hall_block, floor_number, room_number, share_room_on_consent, status, wakeup_consent, wakeup_preference')
      .in('id', participantIds),
    supabase
      .from('participant_wakeup_preferences')
      .select('registration_id, participation_preference, preferred_wakeup_time, preferred_contact_method, can_wake_in_person, availability_status, max_assignees')
      .in('registration_id', participantIds),
    supabase
      .from('wakeup_requests')
      .select('registration_id, role_preference, consent_granted, status')
      .in('registration_id', participantIds),
  ]);

  if (registrationError || preferenceError || requestError) {
    throw new Error(
      registrationError?.message ??
        preferenceError?.message ??
        requestError?.message ??
        'Unable to verify participant eligibility.'
    );
  }

  const caller = registrations?.find((item) => item.id === callerRegistrationId);
  const receiver = registrations?.find((item) => item.id === receiverRegistrationId);
  if (!caller || !receiver || caller.hall_id !== receiver.hall_id) {
    throw new Error('Participants must belong to the same location.');
  }
  assertAdminCanAccessHall(admin, caller.hall_id);

  const { data: hall, error: hallError } = await supabase
    .from('halls')
    .select('id, code, location_kind, launch_status, is_active')
    .eq('id', caller.hall_id)
    .maybeSingle();
  if (hallError) throw new Error(hallError.message);
  if (
    !hall ||
    !hall.is_active ||
    hall.location_kind !== 'residential_hall' ||
    !RESIDENTIAL_HALL_CODES.includes(hall.code as (typeof RESIDENTIAL_HALL_CODES)[number]) ||
    hall.launch_status !== 'active'
  ) {
    throw new Error('Buddy matching is available only in an active residential location.');
  }

  const callerPreference = preferences?.find(
    (item) => item.registration_id === callerRegistrationId
  );
  const receiverPreference = preferences?.find(
    (item) => item.registration_id === receiverRegistrationId
  );
  const callerRequest = requests?.find(
    (item) => item.registration_id === callerRegistrationId
  );
  const receiverRequest = requests?.find(
    (item) => item.registration_id === receiverRegistrationId
  );
  if (
    !caller.wakeup_consent ||
    !receiver.wakeup_consent ||
    !['pending', 'active'].includes(caller.status) ||
    !['pending', 'active'].includes(receiver.status) ||
    !callerPreference ||
    !receiverPreference ||
    !['caller', 'both'].includes(callerPreference.participation_preference) ||
    !['receiver', 'both'].includes(receiverPreference.participation_preference) ||
    callerPreference.availability_status !== 'active' ||
    receiverPreference.availability_status !== 'active' ||
    caller.wakeup_preference === 'none' ||
    receiver.wakeup_preference === 'none' ||
    !callerRequest?.consent_granted ||
    !receiverRequest?.consent_granted ||
    callerRequest.status !== 'active' ||
    receiverRequest.status !== 'active'
  ) {
    throw new Error('Both participants must have active Wake-Up Buddy consent and preferences.');
  }
  if (
    receiverPreference.preferred_contact_method === 'in_person_room' &&
    !callerPreference.can_wake_in_person
  ) {
    throw new Error('In-person room requests require a caller who can wake participants in person.');
  }

  const inPersonRoomNumbers = [
    ...(callerPreference.preferred_contact_method === 'in_person_room' ? [caller.room_number] : []),
    ...(receiverPreference.preferred_contact_method === 'in_person_room' ? [receiver.room_number] : []),
  ].filter((roomNumber): roomNumber is string => Boolean(roomNumber));
  if (
    (callerPreference.preferred_contact_method === 'in_person_room' &&
      (!caller.room_number || !caller.share_room_on_consent)) ||
    (receiverPreference.preferred_contact_method === 'in_person_room' &&
      (!receiver.room_number || !receiver.share_room_on_consent))
  ) {
    throw new Error('In-person room contact requires a room number.');
  }
  if (inPersonRoomNumbers.length > 0) {
    const { data: roomConsents, error: roomConsentError } = await supabase
      .from('room_consents')
      .select('room_number, knocking_allowed')
      .eq('hall_id', caller.hall_id)
      .in('room_number', inPersonRoomNumbers);
    if (roomConsentError) throw new Error(roomConsentError.message);
    const allowedRooms = new Set(
      (roomConsents ?? [])
        .filter((room) => room.knocking_allowed)
        .map((room) => room.room_number)
    );
    if (inPersonRoomNumbers.some((roomNumber) => !allowedRooms.has(roomNumber))) {
      throw new Error('In-person room contact requires unanimous consent from room occupants.');
    }
  }

  const [
    { data: receiverAssignments, error: receiverAssignmentError },
    { count, error: countError },
    { data: forwardMatches, error: forwardMatchError },
    { data: reverseMatches, error: reverseMatchError },
  ] =
    await Promise.all([
      supabase
        .from('buddy_matches')
        .select('id')
        .eq('receiver_registration_id', receiverRegistrationId)
        .in('status', [...OPEN_MATCH_STATUSES]),
      supabase
        .from('buddy_matches')
        .select('id', { count: 'exact', head: true })
        .eq('caller_registration_id', callerRegistrationId)
        .in('status', [...OPEN_MATCH_STATUSES]),
      supabase
        .from('buddy_matches')
        .select('id')
        .eq('caller_registration_id', callerRegistrationId)
        .eq('receiver_registration_id', receiverRegistrationId)
        .in('status', [...OPEN_MATCH_STATUSES]),
      supabase
        .from('buddy_matches')
        .select('id')
        .eq('caller_registration_id', receiverRegistrationId)
        .eq('receiver_registration_id', callerRegistrationId)
        .in('status', [...OPEN_MATCH_STATUSES]),
    ]);

  if (receiverAssignmentError || countError || forwardMatchError || reverseMatchError) {
    throw new Error(
      receiverAssignmentError?.message ??
        countError?.message ??
        forwardMatchError?.message ??
        reverseMatchError?.message
    );
  }
  if ((receiverAssignments?.length ?? 0) > 0) {
    throw new Error('This receiver already has an open buddy match.');
  }
  if ((count ?? 0) >= callerPreference.max_assignees) {
    throw new Error('This caller has reached their maximum number of matches.');
  }
  if ((forwardMatches?.length ?? 0) > 0 || (reverseMatches?.length ?? 0) > 0) {
    throw new Error('These participants already have an open match with one another.');
  }

  const { data: match, error } = await supabase
    .from('buddy_matches')
    .insert({
      caller_registration_id: callerRegistrationId,
      receiver_registration_id: receiverRegistrationId,
      seeker_registration_id: receiverRegistrationId,
      hall_id: caller.hall_id,
      scheduled_time: receiverPreference.preferred_wakeup_time,
      caller_consented: false,
      receiver_consented: false,
      caller_consent: false,
      seeker_consent: false,
      status: 'suggested',
      assigned_by: admin.userId,
    })
    .select('id')
    .single();

  if (error) throw new Error(`Unable to suggest the buddy match: ${error.message}`);

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action: 'CREATE_BUDDY_MATCH',
    targetTable: 'buddy_matches',
    targetId: match.id,
    metadata: { hallId: caller.hall_id, workflow: 'manual_suggestion' },
  });
  await notifyWakeupParticipants(
    supabase,
    [callerRegistrationId, receiverRegistrationId],
    'matchSuggested'
  );

  revalidatePath('/admin/dashboard');
}

export async function runAutoBuddyMatch(formData: FormData) {
  const admin = await requireAdminRole([
    'super_admin',
    'diu_wide_coordinator',
    'coordinator',
    'hall_coordinator',
    'wakeup_coordinator',
  ]);
  const supabase = await createSupabaseServerClient();
  const hallId = String(formData.get('hallId') ?? '');
  if (!UUID_PATTERN.test(hallId)) throw new Error('Select a valid residential location.');
  assertAdminCanAccessHall(admin, hallId);

  const { data: hall, error: hallError } = await supabase
    .from('halls')
    .select('id, code, location_kind, launch_status, is_active')
    .eq('id', hallId)
    .maybeSingle();
  if (hallError) throw new Error(hallError.message);
  if (
    !hall ||
    !hall.is_active ||
    hall.location_kind !== 'residential_hall' ||
    !RESIDENTIAL_HALL_CODES.includes(hall.code as (typeof RESIDENTIAL_HALL_CODES)[number]) ||
    hall.launch_status !== 'active'
  ) {
    throw new Error('Auto-match suggestions require an active residential location.');
  }

  const [
    { data: registrations, error: registrationError },
    { data: matches, error: matchError },
  ] = await Promise.all([
    supabase
      .from('registrations')
      .select('id, hall_id, hall_block, floor_number, room_number, share_room_on_consent, preferred_locale, wakeup_preference, wakeup_consent, status')
      .eq('hall_id', hallId)
      .eq('wakeup_consent', true)
      .in('status', ['pending', 'active']),
    supabase
      .from('buddy_matches')
      .select('id, caller_registration_id, receiver_registration_id, status')
      .eq('hall_id', hallId),
  ]);
  if (registrationError || matchError) {
    throw new Error(registrationError?.message ?? matchError?.message);
  }

  const registrationIds = (registrations ?? []).map((item) => item.id);
  if (registrationIds.length === 0) {
    await recordAuditLog({
      actorId: admin.userId,
      actorRole: admin.role,
      action: 'SUGGEST_BUDDY_MATCHES',
      targetTable: 'buddy_matches',
      metadata: { hallId, matchCount: 0 },
    });
    revalidatePath('/admin/dashboard');
    return;
  }

  const [
    { data: preferences, error: preferenceError },
    { data: requests, error: requestError },
  ] = await Promise.all([
    supabase
      .from('participant_wakeup_preferences')
      .select('registration_id, participation_preference, preferred_wakeup_time, preferred_contact_method, can_wake_in_person, availability_status, max_assignees')
      .in('registration_id', registrationIds),
    supabase
      .from('wakeup_requests')
      .select('registration_id, consent_granted, status')
      .in('registration_id', registrationIds),
  ]);
  if (preferenceError || requestError) {
    throw new Error(preferenceError?.message ?? requestError?.message);
  }

  const preferenceById = new Map(
    (preferences ?? []).map((preference) => [preference.registration_id, preference])
  );
  const inPersonRooms = (registrations ?? [])
    .filter(
      (registration) =>
        preferenceById.get(registration.id)?.preferred_contact_method === 'in_person_room'
    )
    .map((registration) => registration.room_number)
    .filter((roomNumber): roomNumber is string => Boolean(roomNumber));
  const { data: roomConsents, error: roomConsentError } =
    inPersonRooms.length > 0
      ? await supabase
          .from('room_consents')
          .select('room_number, knocking_allowed')
          .eq('hall_id', hallId)
          .in('room_number', [...new Set(inPersonRooms)])
      : { data: [], error: null };
  if (roomConsentError) throw new Error(roomConsentError.message);
  const allowedRoomNumbers = new Set(
    (roomConsents ?? [])
      .filter((room) => room.knocking_allowed)
      .map((room) => room.room_number)
  );
  const activeRequestIds = new Set(
    (requests ?? [])
      .filter((request) => request.consent_granted && request.status === 'active')
      .map((request) => request.registration_id)
  );
  const eligible = (registrations ?? [])
    .map((registration) => {
      const preference = preferenceById.get(registration.id);
      return preference ? { ...registration, preference } : null;
    })
    .filter(
      (participant): participant is NonNullable<typeof participant> =>
        Boolean(
          participant &&
            activeRequestIds.has(participant.id) &&
            participant.preference.availability_status === 'active' &&
            (participant.preference.preferred_contact_method !== 'in_person_room' ||
              (Boolean(participant.room_number) &&
                participant.share_room_on_consent &&
                allowedRoomNumbers.has(participant.room_number))) &&
            toMinutes(participant.preference.preferred_wakeup_time) !== null
        )
    );

  const existingMatches = matches ?? [];
  const openMatches = existingMatches.filter((match) =>
    OPEN_MATCH_STATUSES.includes(match.status as (typeof OPEN_MATCH_STATUSES)[number])
  );
  const assignedReceiverIds = new Set(
    openMatches.map((match) => match.receiver_registration_id)
  );
  const existingPairs = new Set(
    openMatches.map(
      (match) =>
        matchPairKey(match.caller_registration_id, match.receiver_registration_id)
    )
  );
  const assignedCounts = new Map<string, number>();
  for (const match of openMatches) {
    assignedCounts.set(
      match.caller_registration_id,
      (assignedCounts.get(match.caller_registration_id) ?? 0) + 1
    );
  }

  const callers = eligible.filter(
    (participant) =>
      participant.preference.participation_preference === 'caller' ||
      participant.preference.participation_preference === 'both'
  );
  const receivers = eligible.filter(
    (participant) =>
      (participant.preference.participation_preference === 'receiver' ||
        participant.preference.participation_preference === 'both') &&
      !assignedReceiverIds.has(participant.id)
  );
  const candidates = callers.flatMap((caller) =>
    receivers
      .filter(
        (receiver) =>
          caller.id !== receiver.id &&
          caller.hall_id === receiver.hall_id &&
          (receiver.preference.preferred_contact_method !== 'in_person_room' ||
            caller.preference.can_wake_in_person) &&
          !existingPairs.has(matchPairKey(caller.id, receiver.id)) &&
          (assignedCounts.get(caller.id) ?? 0) < caller.preference.max_assignees
      )
      .map((receiver) => ({
        caller,
        receiver,
        inPersonSeeker:
          receiver.preference.preferred_contact_method === 'in_person_room',
        locationRank:
          receiver.preference.preferred_contact_method !== 'in_person_room'
            ? 0
            : caller.hall_block === receiver.hall_block &&
                caller.floor_number !== null &&
                caller.floor_number === receiver.floor_number
              ? 0
              : caller.hall_block === receiver.hall_block
                ? 1
                : 2,
        gap: timeDistance(
          toMinutes(caller.preference.preferred_wakeup_time)!,
          toMinutes(receiver.preference.preferred_wakeup_time)!
        ),
      }))
  );
  candidates.sort(
    (left, right) =>
      Number(!left.inPersonSeeker) - Number(!right.inPersonSeeker) ||
      left.locationRank - right.locationRank ||
      left.gap - right.gap ||
      (assignedCounts.get(left.caller.id) ?? 0) -
        (assignedCounts.get(right.caller.id) ?? 0) ||
      left.caller.id.localeCompare(right.caller.id)
  );

  const suggestions: {
    caller_registration_id: string;
    receiver_registration_id: string;
    seeker_registration_id: string;
    hall_id: string;
    scheduled_time: string;
    caller_consented: boolean;
    receiver_consented: boolean;
    caller_consent: boolean;
    seeker_consent: boolean;
    status: 'suggested';
    assigned_by: string;
  }[] = [];
  for (const candidate of candidates) {
    const callerCount = assignedCounts.get(candidate.caller.id) ?? 0;
    if (
      assignedReceiverIds.has(candidate.receiver.id) ||
      callerCount >= candidate.caller.preference.max_assignees
    ) {
      continue;
    }

    suggestions.push({
      caller_registration_id: candidate.caller.id,
      receiver_registration_id: candidate.receiver.id,
      seeker_registration_id: candidate.receiver.id,
      hall_id: hallId,
      scheduled_time: candidate.receiver.preference.preferred_wakeup_time!,
      caller_consented: false,
      receiver_consented: false,
      caller_consent: false,
      seeker_consent: false,
      status: 'suggested',
      assigned_by: admin.userId,
    });
    assignedReceiverIds.add(candidate.receiver.id);
    existingPairs.add(matchPairKey(candidate.caller.id, candidate.receiver.id));
    assignedCounts.set(candidate.caller.id, callerCount + 1);
  }

  let recipientIds: string[] = [];
  if (suggestions.length > 0) {
    const { data: inserted, error } = await supabase
      .from('buddy_matches')
      .insert(suggestions)
      .select('caller_registration_id, receiver_registration_id');
    if (error) throw new Error(`Unable to create match suggestions: ${error.message}`);

    recipientIds = (inserted ?? []).flatMap((match) => [
      match.caller_registration_id,
      match.receiver_registration_id,
    ]);
  }

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action: 'SUGGEST_BUDDY_MATCHES',
    targetTable: 'buddy_matches',
    metadata: { hallId, matchCount: suggestions.length },
  });
  if (recipientIds.length) {
    await notifyWakeupParticipants(supabase, recipientIds, 'matchSuggested');
  }
  revalidatePath('/admin/dashboard');
}

export async function updateBuddyMatchStatus(formData: FormData) {
  const admin = await requireAdminRole([
    'super_admin',
    'diu_wide_coordinator',
    'coordinator',
    'hall_coordinator',
    'wakeup_coordinator',
  ]);
  const supabase = await createSupabaseServerClient();
  const matchId = String(formData.get('matchId') ?? '');
  const status = String(formData.get('status') ?? '');
  if (
    !UUID_PATTERN.test(matchId) ||
    !['active', 'paused', 'completed', 'cancelled'].includes(status)
  ) {
    throw new Error('Select a valid match and status.');
  }

  const match = await getMatchForAdmin(supabase, matchId);
  assertAdminCanAccessHall(admin, match.hall_id);
  if (['completed', 'cancelled'].includes(match.status)) {
    throw new Error('Completed or cancelled matches cannot be changed.');
  }
  if (match.status === status) {
    throw new Error('The buddy match already has that status.');
  }
  if (status === 'completed' && !['active', 'paused'].includes(match.status)) {
    throw new Error('Only an active or paused match can be completed.');
  }
  if (status === 'active') {
    if (!match.caller_consented || !match.receiver_consented) {
      throw new Error('Both participants must consent before the match can be approved.');
    }
    const { data: hall, error: hallError } = await supabase
      .from('halls')
      .select('launch_status, location_kind, is_active')
      .eq('id', match.hall_id)
      .maybeSingle();
    if (hallError) throw new Error(hallError.message);
    if (!hall || !hall.is_active || hall.location_kind !== 'residential_hall' || hall.launch_status !== 'active') {
      throw new Error('Only matches in an active residential location can be approved.');
    }
  }

  const update =
    status === 'active'
      ? { status, approved_by: admin.userId }
      : status === 'cancelled'
        ? {
            status,
            approved_by: null,
            caller_consented: false,
            receiver_consented: false,
          }
        : { status };
  const { error } = await supabase
    .from('buddy_matches')
    .update(update)
    .eq('id', matchId);
  if (error) throw new Error(`Unable to update buddy match: ${error.message}`);

  const event: WakeupNotificationEvent =
    status === 'active'
      ? 'matchApproved'
      : status === 'paused'
        ? 'matchPaused'
        : status === 'completed'
          ? 'matchCompleted'
          : 'matchCancelled';
  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action:
      status === 'active'
        ? 'APPROVE_BUDDY_MATCH'
        : status === 'cancelled'
          ? 'CANCEL_BUDDY_MATCH'
          : status === 'completed'
            ? 'COMPLETE_BUDDY_MATCH'
            : 'UPDATE_BUDDY_MATCH_STATUS',
    targetTable: 'buddy_matches',
    targetId: matchId,
    metadata: { previousStatus: match.status, status },
  });
  await notifyWakeupParticipants(
    supabase,
    [match.caller_registration_id, match.receiver_registration_id],
    event
  );
  revalidatePath('/admin/dashboard');
}

export async function rejectSuggestedBuddyMatch(formData: FormData) {
  const admin = await requireAdminRole([
    'super_admin',
    'diu_wide_coordinator',
    'coordinator',
    'hall_coordinator',
    'wakeup_coordinator',
  ]);
  const supabase = await createSupabaseServerClient();
  const matchId = String(formData.get('matchId') ?? '');
  if (!UUID_PATTERN.test(matchId)) throw new Error('Select a valid buddy match.');

  const match = await getMatchForAdmin(supabase, matchId);
  assertAdminCanAccessHall(admin, match.hall_id);
  if (!['suggested', 'awaiting_consent', 'waiting'].includes(match.status)) {
    throw new Error('Only a pending match suggestion can be rejected.');
  }

  const { error } = await supabase
    .from('buddy_matches')
    .update({
      status: 'cancelled',
      caller_consented: false,
      receiver_consented: false,
      approved_by: null,
    })
    .eq('id', matchId);
  if (error) throw new Error(`Unable to reject buddy match: ${error.message}`);

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action: 'REJECT_BUDDY_MATCH',
    targetTable: 'buddy_matches',
    targetId: matchId,
    metadata: { previousStatus: match.status },
  });
  await notifyWakeupParticipants(
    supabase,
    [match.caller_registration_id, match.receiver_registration_id],
    'matchRejected'
  );
  revalidatePath('/admin/dashboard');
}

export async function resolveBuddyChangeRequest(formData: FormData) {
  const admin = await requireAdminRole([
    'super_admin',
    'diu_wide_coordinator',
    'coordinator',
    'hall_coordinator',
    'wakeup_coordinator',
  ]);
  const supabase = await createSupabaseServerClient();
  const requestId = String(formData.get('requestId') ?? '');
  const resolution = String(formData.get('resolution') ?? '');
  if (!UUID_PATTERN.test(requestId) || !['resolved', 'rejected'].includes(resolution)) {
    throw new Error('Select a valid Buddy change request and resolution.');
  }

  const { data: request, error: requestError } = await supabase
    .from('buddy_change_requests')
    .select('id, registration_id, match_id, hall_id, status')
    .eq('id', requestId)
    .maybeSingle();
  if (requestError) throw new Error(requestError.message);
  if (!request || request.status !== 'pending') {
    throw new Error('Select a pending Buddy change request.');
  }

  const match = request.match_id
    ? await getMatchForAdmin(supabase, request.match_id)
    : null;
  if (match) assertAdminCanAccessHall(admin, match.hall_id);
  else if (request.hall_id) assertAdminCanAccessHall(admin, request.hall_id);

  if (
    match &&
    resolution === 'resolved' &&
    OPEN_MATCH_STATUSES.includes(match.status as (typeof OPEN_MATCH_STATUSES)[number])
  ) {
    const { error: cancelError } = await supabase
      .from('buddy_matches')
      .update({
        status: 'cancelled',
        approved_by: null,
        caller_consented: false,
        receiver_consented: false,
      })
      .eq('id', match.id);
    if (cancelError) {
      throw new Error(`Unable to cancel the match for this request: ${cancelError.message}`);
    }
    await recordAuditLog({
      actorId: admin.userId,
      actorRole: admin.role,
      action: 'CANCEL_BUDDY_MATCH_FOR_CHANGE_REQUEST',
      targetTable: 'buddy_matches',
      targetId: match.id,
      metadata: { requestId },
    });
    await notifyWakeupParticipants(
      supabase,
      [match.caller_registration_id, match.receiver_registration_id],
      'matchCancelled'
    );
  }

  const { data, error } = await supabase
    .from('buddy_change_requests')
    .update({ status: resolution })
    .eq('id', requestId)
    .eq('status', 'pending')
    .select('id')
    .maybeSingle();
  if (error || !data) {
    throw new Error(error?.message ?? 'The Buddy change request was already updated.');
  }

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action:
      resolution === 'resolved'
        ? 'RESOLVE_BUDDY_CHANGE_REQUEST'
        : 'REJECT_BUDDY_CHANGE_REQUEST',
    targetTable: 'buddy_change_requests',
    targetId: requestId,
    metadata: { matchId: request.match_id, resolution },
  });
  await notifyWakeupParticipants(
    supabase,
    [request.registration_id],
    resolution === 'resolved' ? 'changeResolved' : 'changeRejected'
  );
  revalidatePath('/admin/dashboard');
}

export async function updateParticipantAdmin(formData: FormData) {
  const admin = await requireAdminRole([
    'super_admin',
    'diu_wide_coordinator',
    'coordinator',
    'hall_coordinator',
    'wakeup_coordinator',
  ]);
  const supabase = await createSupabaseServerClient();

  const registrationId = String(formData.get('registrationId') ?? '').trim();
  const fullName = String(formData.get('fullName') ?? '').trim();
  const hallBlockRaw = String(formData.get('hallBlock') ?? '').trim();
  const hallBlock = ['A', 'B', 'C'].includes(hallBlockRaw) ? hallBlockRaw : null;
  const floorRaw = String(formData.get('floorNumber') ?? '').trim();
  const floorNumber = floorRaw ? Number(floorRaw) : null;
  const roomNumber = String(formData.get('roomNumber') ?? '').trim() || null;
  const preference = String(formData.get('preference') ?? '').trim() as
    | 'caller'
    | 'receiver'
    | 'both';
  const preferredWakeupTime = String(formData.get('preferredWakeupTime') ?? '').trim() || null;
  const contactMethod = String(formData.get('contactMethod') ?? '').trim() as
    | 'phone_call'
    | 'whatsapp'
    | 'in_person_room';
  const availabilityStatus = String(formData.get('availabilityStatus') ?? '').trim() as
    | 'active'
    | 'paused'
    | 'withdrawn';
  const maxAssignees = Math.min(3, Math.max(1, Number(formData.get('maxAssignees') ?? 1) || 1));

  if (
    !UUID_PATTERN.test(registrationId) ||
    !fullName ||
    !['caller', 'receiver', 'both'].includes(preference) ||
    !['phone_call', 'whatsapp', 'in_person_room'].includes(contactMethod) ||
    !['active', 'paused', 'withdrawn'].includes(availabilityStatus)
  ) {
    throw new Error('Invalid participant details.');
  }

  const { data: existing, error: fetchError } = await supabase
    .from('registrations')
    .select('id, hall_id')
    .eq('id', registrationId)
    .maybeSingle();

  if (fetchError || !existing) {
    throw new Error(fetchError?.message ?? 'Participant not found.');
  }
  assertAdminCanAccessHall(admin, existing.hall_id);

  const legacyPreference = preference === 'receiver' ? 'seeker' : preference;
  const canWakeInPerson =
    preference !== 'receiver' && contactMethod === 'in_person_room';

  const { error: regError } = await supabase
    .from('registrations')
    .update({
      full_name: fullName,
      hall_block: hallBlock,
      floor_number: floorNumber,
      room_number: roomNumber,
      wakeup_preference: legacyPreference,
      share_room_on_consent: contactMethod === 'in_person_room',
      can_wake_in_person: canWakeInPerson,
    })
    .eq('id', registrationId);

  if (regError) throw new Error(`Unable to update participant: ${regError.message}`);

  const { error: prefError } = await supabase
    .from('participant_wakeup_preferences')
    .update({
      participation_preference: preference,
      preferred_wakeup_time: preferredWakeupTime,
      preferred_contact_method: contactMethod,
      availability_status: availabilityStatus,
      max_assignees: maxAssignees,
      can_wake_in_person: canWakeInPerson,
      updated_at: new Date().toISOString(),
    })
    .eq('registration_id', registrationId);

  if (prefError) throw new Error(`Unable to update wake-up preferences: ${prefError.message}`);

  await supabase
    .from('wakeup_requests')
    .update({
      role_preference: legacyPreference,
      floor_number: floorNumber,
      status:
        availabilityStatus === 'paused'
          ? 'paused'
          : availabilityStatus === 'withdrawn'
            ? 'cancelled'
            : 'active',
      updated_at: new Date().toISOString(),
    })
    .eq('registration_id', registrationId);

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action: 'UPDATE_PARTICIPANT',
    targetTable: 'registrations',
    targetId: registrationId,
    metadata: { fullName, preference, availabilityStatus },
  });

  revalidatePath('/admin/dashboard');
}

export async function deleteParticipantAdmin(formData: FormData) {
  const admin = await requireAdminRole([
    'super_admin',
    'diu_wide_coordinator',
    'coordinator',
    'hall_coordinator',
    'wakeup_coordinator',
  ]);
  const supabase = await createSupabaseServerClient();
  const registrationId = String(formData.get('registrationId') ?? '').trim();

  if (!UUID_PATTERN.test(registrationId)) {
    throw new Error('Invalid participant ID.');
  }

  const { data: existing, error: fetchError } = await supabase
    .from('registrations')
    .select('id, full_name, hall_id')
    .eq('id', registrationId)
    .maybeSingle();

  if (fetchError || !existing) {
    throw new Error(fetchError?.message ?? 'Participant not found.');
  }
  assertAdminCanAccessHall(admin, existing.hall_id);

  await Promise.all([
    supabase
      .from('buddy_matches')
      .delete()
      .or(
        `caller_registration_id.eq.${registrationId},receiver_registration_id.eq.${registrationId}`
      ),
    supabase
      .from('buddy_change_requests')
      .delete()
      .eq('registration_id', registrationId),
    supabase
      .from('participant_notifications')
      .delete()
      .eq('registration_id', registrationId),
    supabase
      .from('wakeup_requests')
      .delete()
      .eq('registration_id', registrationId),
    supabase
      .from('participant_wakeup_preferences')
      .delete()
      .eq('registration_id', registrationId),
  ]);

  const { error: deleteError } = await supabase
    .from('registrations')
    .delete()
    .eq('id', registrationId);

  if (deleteError) {
    throw new Error(`Unable to delete participant: ${deleteError.message}`);
  }

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action: 'DELETE_PARTICIPANT',
    targetTable: 'registrations',
    targetId: registrationId,
    metadata: { fullName: existing.full_name, hallId: existing.hall_id },
  });

  revalidatePath('/admin/dashboard');
}

export async function updateBuddyMatchAdmin(formData: FormData) {
  const admin = await requireAdminRole([
    'super_admin',
    'diu_wide_coordinator',
    'coordinator',
    'hall_coordinator',
    'wakeup_coordinator',
  ]);
  const supabase = await createSupabaseServerClient();

  const matchId = String(formData.get('matchId') ?? '').trim();
  const callerRegistrationId = String(formData.get('callerRegistrationId') ?? '').trim();
  const receiverRegistrationId = String(formData.get('receiverRegistrationId') ?? '').trim();
  const scheduledTime = String(formData.get('scheduledTime') ?? '').trim() || null;
  const status = String(formData.get('status') ?? '').trim();

  if (
    !UUID_PATTERN.test(matchId) ||
    !UUID_PATTERN.test(callerRegistrationId) ||
    !UUID_PATTERN.test(receiverRegistrationId) ||
    callerRegistrationId === receiverRegistrationId ||
    !['suggested', 'awaiting_consent', 'active', 'paused', 'completed', 'cancelled'].includes(
      status
    )
  ) {
    throw new Error('Please select valid, distinct caller and receiver participants.');
  }

  const existingMatch = await getMatchForAdmin(supabase, matchId);
  assertAdminCanAccessHall(admin, existingMatch.hall_id);

  const { error } = await supabase
    .from('buddy_matches')
    .update({
      caller_registration_id: callerRegistrationId,
      receiver_registration_id: receiverRegistrationId,
      seeker_registration_id: receiverRegistrationId,
      scheduled_time: scheduledTime,
      status,
      updated_at: new Date().toISOString(),
    })
    .eq('id', matchId);

  if (error) {
    throw new Error(`Unable to update buddy match: ${error.message}`);
  }

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action: 'UPDATE_BUDDY_MATCH',
    targetTable: 'buddy_matches',
    targetId: matchId,
    metadata: { callerRegistrationId, receiverRegistrationId, scheduledTime, status },
  });

  revalidatePath('/admin/dashboard');
}

export async function deleteBuddyMatchAdmin(formData: FormData) {
  const admin = await requireAdminRole([
    'super_admin',
    'diu_wide_coordinator',
    'coordinator',
    'hall_coordinator',
    'wakeup_coordinator',
  ]);
  const supabase = await createSupabaseServerClient();
  const matchId = String(formData.get('matchId') ?? '').trim();

  if (!UUID_PATTERN.test(matchId)) {
    throw new Error('Invalid match ID.');
  }

  const existingMatch = await getMatchForAdmin(supabase, matchId);
  assertAdminCanAccessHall(admin, existingMatch.hall_id);

  const { error } = await supabase
    .from('buddy_matches')
    .delete()
    .eq('id', matchId);

  if (error) {
    throw new Error(`Unable to delete buddy match: ${error.message}`);
  }

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action: 'DELETE_BUDDY_MATCH',
    targetTable: 'buddy_matches',
    targetId: matchId,
    metadata: { hallId: existingMatch.hall_id },
  });

  revalidatePath('/admin/dashboard');
}