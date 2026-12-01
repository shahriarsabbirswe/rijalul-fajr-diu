'use server';

import { headers } from 'next/headers';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { registrationSchema } from '@/lib/validation/registration';
import { DIU_LOCATION_CODES } from '@/lib/i18n/locations';
import { bdPhoneLookupValues, normalizeBdPhone } from '@/lib/phone';

const submissionWindow = new Map<string, { count: number; resetAt: number }>();
const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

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
      preferred_locale: data.preferredLocale,
      participation_preference: data.participationPreference,
      volunteer_interest: data.participationPreference !== 'regular',
      wakeup_preference: legacyWakeupPreference,
      privacy_consent: true,
      wakeup_consent: data.wakeupPreference !== 'none',
      status: 'pending',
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

  return {
    ok: true as const,
    referenceId: inserted.reference_id,
  };
}
