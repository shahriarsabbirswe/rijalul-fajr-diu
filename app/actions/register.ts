'use server';

import { headers } from 'next/headers';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { registrationSchema } from '@/lib/validation/registration';
import { DIU_LOCATION_CODES } from '@/lib/i18n/locations';
import { bdPhoneLookupValues, normalizeBdPhone } from '@/lib/phone';
import type { AppLocale } from '@/lib/i18n/brand';
import {
  getWakeupNotification,
  type WakeupNotificationEvent,
} from '@/lib/wakeup/notifications';

const submissionWindow = new Map<string, { count: number; resetAt: number }>();
const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const OPEN_MATCH_STATUSES = [
  'waiting',
  'suggested',
  'awaiting_consent',
  'active',
  'paused',
] as const;

function logDatabaseError(
  context: string,
  error: { code: string; message: string; details: string; hint: string }
) {
  console.error(context, {
    code: error.code,
    message: error.message,
    details: error.details,
    hint: error.hint,
  });
}

function checkRateLimit(ip: string, maxRequests = 5, windowMs = 10 * 60 * 1000): boolean {
  const now = Date.now();
  const entry = submissionWindow.get(ip);
  if (!entry || entry.resetAt < now) {
    submissionWindow.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

function isAppLocale(value: string | null | undefined): value is AppLocale {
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

async function notifyMatchedParticipants(
  supabaseAdmin: ReturnType<typeof createSupabaseAdminClient>,
  registrationIds: string[],
  event: WakeupNotificationEvent
) {
  const uniqueIds = [...new Set(registrationIds)];
  if (uniqueIds.length === 0) return;

  const { data: participants, error: participantError } = await supabaseAdmin
    .from('registrations')
    .select('id, preferred_locale')
    .in('id', uniqueIds);

  if (participantError) {
    console.error('Unable to load auto-match notification recipients:', participantError);
    return;
  }

  const notifications = (participants ?? []).map((participant) => {
    const locale = isAppLocale(participant.preferred_locale)
      ? participant.preferred_locale
      : 'en';
    const notification = getWakeupNotification(locale, event);
    return {
      registration_id: participant.id,
      title: notification.title,
      message: notification.message,
      type: notification.type,
    };
  });

  if (notifications.length === 0) return;

  const { error } = await supabaseAdmin
    .from('participant_notifications')
    .insert(notifications);

  if (error) {
    console.error('Unable to insert auto-match notifications:', {
      code: error.code,
      message: error.message,
    });
  }
}

async function attemptAutoMatch(
  supabaseAdmin: ReturnType<typeof createSupabaseAdminClient>,
  registrationId: string
) {
  const { data: targetRegistration, error: targetError } = await supabaseAdmin
    .from('registrations')
    .select('id, hall_id, wakeup_consent, status')
    .eq('id', registrationId)
    .maybeSingle();

  if (
    targetError ||
    !targetRegistration ||
    !targetRegistration.hall_id ||
    !targetRegistration.wakeup_consent ||
    !['pending', 'active'].includes(targetRegistration.status)
  ) {
    return;
  }

  const hallId = targetRegistration.hall_id;

  const [
    { data: registrations, error: registrationError },
    { data: matches, error: matchError },
  ] = await Promise.all([
    supabaseAdmin
      .from('registrations')
      .select(
        'id, hall_id, hall_block, floor_number, room_number, share_room_on_consent, preferred_locale, wakeup_preference, wakeup_consent, status'
      )
      .eq('hall_id', hallId)
      .eq('wakeup_consent', true)
      .in('status', ['pending', 'active']),
    supabaseAdmin
      .from('buddy_matches')
      .select('id, caller_registration_id, receiver_registration_id, status')
      .eq('hall_id', hallId),
  ]);

  if (registrationError || matchError || !registrations || registrations.length < 2) {
    return;
  }

  const registrationIds = registrations.map((item) => item.id);

  const [
    { data: preferences, error: preferenceError },
    { data: requests, error: requestError },
  ] = await Promise.all([
    supabaseAdmin
      .from('participant_wakeup_preferences')
      .select(
        'registration_id, participation_preference, preferred_wakeup_time, preferred_contact_method, can_wake_in_person, availability_status, max_assignees'
      )
      .in('registration_id', registrationIds),
    supabaseAdmin
      .from('wakeup_requests')
      .select('registration_id, consent_granted, status')
      .in('registration_id', registrationIds),
  ]);

  if (preferenceError || requestError) {
    return;
  }

  const preferenceById = new Map(
    (preferences ?? []).map((preference) => [preference.registration_id, preference])
  );

  const inPersonRooms = registrations
    .filter(
      (registration) =>
        preferenceById.get(registration.id)?.preferred_contact_method === 'in_person_room'
    )
    .map((registration) => registration.room_number)
    .filter((roomNumber): roomNumber is string => Boolean(roomNumber));

  const { data: roomConsents, error: roomConsentError } =
    inPersonRooms.length > 0
      ? await supabaseAdmin
          .from('room_consents')
          .select('room_number, knocking_allowed')
          .eq('hall_id', hallId)
          .in('room_number', [...new Set(inPersonRooms)])
      : { data: [], error: null };

  if (roomConsentError) {
    return;
  }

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

  const eligible = registrations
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

  const newParticipant = eligible.find((p) => p.id === registrationId);
  if (!newParticipant) {
    return;
  }

  const openMatches = (matches ?? []).filter((match) =>
    OPEN_MATCH_STATUSES.includes(match.status as (typeof OPEN_MATCH_STATUSES)[number])
  );

  const assignedReceiverIds = new Set(
    openMatches.map((match) => match.receiver_registration_id)
  );
  const existingPairs = new Set(
    openMatches.map((match) =>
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
          (caller.id === registrationId || receiver.id === registrationId) &&
          caller.id !== receiver.id &&
          caller.hall_id === receiver.hall_id &&
          (receiver.preference.preferred_contact_method !== 'in_person_room' ||
            caller.preference.can_wake_in_person) &&
          !existingPairs.has(matchPairKey(caller.id, receiver.id)) &&
          (assignedCounts.get(caller.id) ?? 0) <
            Math.min(caller.preference.max_assignees, 3)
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

  if (candidates.length === 0) {
    return;
  }

  candidates.sort(
    (left, right) =>
      Number(!left.inPersonSeeker) - Number(!right.inPersonSeeker) ||
      left.locationRank - right.locationRank ||
      left.gap - right.gap ||
      (assignedCounts.get(left.caller.id) ?? 0) -
        (assignedCounts.get(right.caller.id) ?? 0) ||
      left.caller.id.localeCompare(right.caller.id)
  );

  const bestMatch = candidates[0];

  const { error: insertMatchError } = await supabaseAdmin
    .from('buddy_matches')
    .insert({
      caller_registration_id: bestMatch.caller.id,
      receiver_registration_id: bestMatch.receiver.id,
      seeker_registration_id: bestMatch.receiver.id,
      hall_id: hallId,
      scheduled_time: bestMatch.receiver.preference.preferred_wakeup_time!,
      caller_consented: false,
      receiver_consented: false,
      caller_consent: false,
      seeker_consent: false,
      status: 'awaiting_consent',
      assigned_by: null,
    });

  if (insertMatchError) {
    console.error('Auto-match insert skipped or conflicted:', {
      code: insertMatchError.code,
      message: insertMatchError.message,
    });
    return;
  }

  await notifyMatchedParticipants(
    supabaseAdmin,
    [bestMatch.caller.id, bestMatch.receiver.id],
    'matchSuggested'
  );
}

export async function submitRegistration(rawInput: unknown) {
  const headerStore = await headers();
  const clientIp = headerStore.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';

  if (!checkRateLimit(clientIp)) {
    return { ok: false as const, errorCode: 'RATE_LIMITED' };
  }

  const parsed = registrationSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: 'VALIDATION_ERROR',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  let supabaseAdmin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    supabaseAdmin = createSupabaseAdminClient();
  } catch (error) {
    console.error('Unable to initialize the registration database client:', error);
    return { ok: false as const, errorCode: 'SERVER_ERROR' };
  }

  const { data: setting, error: settingError } = await supabaseAdmin
    .from('site_settings')
    .select('value')
    .eq('key', 'registration_open')
    .single();

  if (settingError || !setting) {
    if (settingError) {
      logDatabaseError('Unable to read registration setting:', settingError);
    } else {
      console.error('Registration setting is missing.');
    }
    return { ok: false as const, errorCode: 'SERVER_ERROR' };
  }

  const registrationSetting = setting.value as { enabled?: unknown } | null;
  if (!registrationSetting || typeof registrationSetting.enabled !== 'boolean') {
    console.error('Registration setting is not configured correctly.');
    return { ok: false as const, errorCode: 'SERVER_ERROR' };
  }
  if (!registrationSetting.enabled) {
    return { ok: false as const, errorCode: 'REGISTRATION_CLOSED' };
  }

  const phoneNumber = normalizeBdPhone(parsed.data.phoneNumber);
  if (!phoneNumber) {
    return {
      ok: false as const,
      errorCode: 'VALIDATION_ERROR',
      fieldErrors: { phoneNumber: ['phoneInvalid'] },
    };
  }
  const data = { ...parsed.data, phoneNumber };
  const legacyWakeupPreference =
    data.wakeupPreference === 'receiver' ? 'seeker' : data.wakeupPreference;
  const identifier = data.hallId.trim();
  const lookupColumns: ('id' | 'code' | 'name_en' | 'name_bn' | 'name_ar')[] = [];
  if (UUID_PATTERN.test(identifier)) lookupColumns.push('id');
  lookupColumns.push('code', 'name_en', 'name_bn', 'name_ar');

  let activeHall:
    | { id: string; code: string; location_kind: string | null }
    | null = null;
  let hallError:
    | { code: string; message: string; details: string; hint: string }
    | null = null;

  for (const column of lookupColumns) {
    const lookupValue = column === 'code' ? identifier.toUpperCase() : identifier;
    const result = await supabaseAdmin
      .from('halls')
      .select('id, code, location_kind')
      .in('code', [...DIU_LOCATION_CODES])
      .eq('is_active', true)
      .eq(column, lookupValue)
      .maybeSingle();

    if (result.error) {
      hallError = result.error;
      break;
    }
    if (result.data) {
      activeHall = result.data;
      break;
    }
  }

  if (hallError) {
    logDatabaseError('Unable to validate registration location:', hallError);
    return { ok: false as const, errorCode: 'SERVER_ERROR' };
  }
  if (!activeHall) {
    return { ok: false as const, errorCode: 'HALL_UNAVAILABLE' };
  }
  if (activeHall.location_kind === 'central_mosque' && data.wakeupPreference !== 'none') {
    return { ok: false as const, errorCode: 'WAKEUP_UNAVAILABLE_FOR_MOSQUE' };
  }
  if (
    activeHall.location_kind === 'residential_hall' &&
    (!data.hallBlock ||
      !data.floorNumber ||
      !data.roomNumber?.trim() ||
      data.roomNumber.trim().length > 20)
  ) {
    return {
      ok: false as const,
      errorCode: 'VALIDATION_ERROR',
      fieldErrors: {
        ...(!data.hallBlock ? { hallBlock: ['hallBlockRequired'] } : {}),
        ...(!data.floorNumber ? { floorNumber: ['floorRequired'] } : {}),
        ...(!data.roomNumber?.trim() || data.roomNumber.trim().length > 20
          ? { roomNumber: [data.roomNumber?.trim() ? 'roomNumberMax' : 'roomNumberRequired'] }
          : {}),
      },
    };
  }

  const { data: existingRegistration, error: duplicateCheckError } = await supabaseAdmin
    .from('registrations')
    .select('id')
    .in('phone_number', bdPhoneLookupValues(data.phoneNumber))
    .limit(1)
    .maybeSingle();

  if (duplicateCheckError) {
    logDatabaseError('Unable to check registration phone uniqueness:', duplicateCheckError);
    return { ok: false as const, errorCode: 'SERVER_ERROR' };
  }
  if (existingRegistration) {
    return { ok: false as const, errorCode: 'DUPLICATE_PHONE' };
  }

  const canWakeInPerson =
    data.wakeupPreference !== 'none' &&
    data.wakeupPreference !== 'receiver' &&
    data.preferredContactMethod === 'in_person_room';

  const { data: inserted, error } = await supabaseAdmin
    .from('registrations')
    .insert({
      full_name: data.fullName,
      department: data.department,
      hall_id: activeHall.id,
      hall_block:
        activeHall.location_kind === 'residential_hall' ? data.hallBlock : null,
      floor_number:
        activeHall.location_kind === 'residential_hall' ? data.floorNumber : null,
      phone_number: data.phoneNumber,
      room_number:
        activeHall.location_kind === 'residential_hall'
          ? data.roomNumber?.trim()
          : null,
      share_room_on_consent:
        data.wakeupPreference !== 'none' &&
        data.preferredContactMethod === 'in_person_room',
      can_wake_in_person: canWakeInPerson,
      preferred_locale: data.preferredLocale,
      participation_preference: data.participationPreference,
      volunteer_interest: data.participationPreference !== 'regular',
      wakeup_preference: legacyWakeupPreference,
      privacy_consent: true,
      wakeup_consent: data.wakeupPreference !== 'none',
      status: 'active',
    })
    .select('id, reference_id')
    .single();

  if (error || !inserted) {
    if (error) {
      logDatabaseError('Registration insert failed:', error);
    } else {
      console.error('Registration insert returned no row and no database error.');
    }
    if (
      error?.code === '23505' &&
      error.message.includes('idx_registrations_phone_number_unique')
    ) {
      return { ok: false as const, errorCode: 'DUPLICATE_PHONE' };
    }
    return { ok: false as const, errorCode: 'SERVER_ERROR' };
  }

  if (data.wakeupPreference !== 'none') {
    const { error: preferenceError } = await supabaseAdmin
      .from('participant_wakeup_preferences')
      .insert({
        registration_id: inserted.id,
        participation_preference: data.wakeupPreference,
        preferred_wakeup_time: data.preferredWakeupTime,
        preferred_contact_method: data.preferredContactMethod,
        availability_status: 'active',
        max_assignees: 1,
        can_wake_in_person: canWakeInPerson,
      });

    if (preferenceError) {
      logDatabaseError('Participant wake-up preference insert failed:', preferenceError);
      const { error: rollbackError } = await supabaseAdmin
        .from('registrations')
        .delete()
        .eq('id', inserted.id);
      if (rollbackError) {
        logDatabaseError('Registration rollback failed:', rollbackError);
      }
      return { ok: false as const, errorCode: 'SERVER_ERROR' };
    }

    const { error: wakeupError } = await supabaseAdmin.from('wakeup_requests').insert({
      registration_id: inserted.id,
      role_preference: legacyWakeupPreference,
      floor_number: data.floorNumber ?? null,
      max_seekers: 1,
      consent_granted: true,
      status: 'active',
    });
    if (wakeupError) {
      logDatabaseError('Wake-up request insert failed:', wakeupError);
      const { error: rollbackError } = await supabaseAdmin
        .from('registrations')
        .delete()
        .eq('id', inserted.id);
      if (rollbackError) {
        logDatabaseError('Registration rollback failed:', rollbackError);
      }
      return { ok: false as const, errorCode: 'SERVER_ERROR' };
    }
  }

  if (data.participationPreference !== 'regular') {
    const { error: volunteerError } = await supabaseAdmin.from('volunteers').insert({
      registration_id: inserted.id,
      is_active: true,
    });
    if (volunteerError) {
      logDatabaseError('Volunteer record insert failed:', volunteerError);
      const { error: rollbackError } = await supabaseAdmin
        .from('registrations')
        .delete()
        .eq('id', inserted.id);
      if (rollbackError) {
        logDatabaseError('Registration rollback failed:', rollbackError);
      }
      return { ok: false as const, errorCode: 'SERVER_ERROR' };
    }
  }

  if (
    data.wakeupPreference !== 'none' &&
    activeHall.location_kind === 'residential_hall'
  ) {
    try {
      await attemptAutoMatch(supabaseAdmin, inserted.id);
    } catch (autoMatchError) {
      console.error('Auto-match attempt failed unexpectedly:', autoMatchError);
    }
  }

  return {
    ok: true as const,
    referenceId: inserted.reference_id,
  };
}