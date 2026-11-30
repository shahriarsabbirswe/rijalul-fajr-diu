'use server';

import { headers } from 'next/headers';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { registrationSchema } from '@/lib/validation/registration';

const submissionWindow = new Map<string, { count: number; resetAt: number }>();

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

  const supabaseAdmin = createSupabaseAdminClient();
  const { data: setting, error: settingError } = await supabaseAdmin
    .from('site_settings')
    .select('value')
    .eq('key', 'registration_open')
    .single();

  if (settingError || !setting) {
    console.error('Unable to read registration setting:', settingError?.code ?? 'missing setting');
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

  const data = parsed.data;
  const { data: activeHall, error: hallError } = await supabaseAdmin
    .from('halls')
    .select('id, code')
    .eq('id', data.hallId)
    .eq('code', 'YKSG-2')
    .eq('is_active', true)
    .maybeSingle();

  if (hallError) {
    console.error('Unable to validate registration location:', hallError.code);
    return { ok: false as const, errorCode: 'SERVER_ERROR' };
  }
  if (!activeHall) {
    return { ok: false as const, errorCode: 'HALL_UNAVAILABLE' };
  }

  const { data: existingRegistration, error: duplicateCheckError } = await supabaseAdmin
    .from('registrations')
    .select('id')
    .eq('phone_number', data.phoneNumber)
    .maybeSingle();

  if (duplicateCheckError) {
    console.error('Unable to check registration phone uniqueness:', duplicateCheckError.code);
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
      hall_id: data.hallId,
      floor_number: data.floorNumber ?? null,
      phone_number: data.phoneNumber,
      preferred_locale: data.preferredLocale,
      participation_preference: data.participationPreference,
      volunteer_interest: data.participationPreference !== 'regular',
      wakeup_preference: data.wakeupPreference,
      privacy_consent: true,
      wakeup_consent: data.wakeupPreference !== 'none',
      status: 'pending',
    })
    .select('id, reference_id')
    .single();

  if (error) {
    if (
      error.code === '23505' &&
      error.message.includes('idx_registrations_phone_number_unique')
    ) {
      return { ok: false as const, errorCode: 'DUPLICATE_PHONE' };
    }
    console.error('Registration insert failed:', error.code);
    return { ok: false as const, errorCode: 'SERVER_ERROR' };
  }

  if (data.wakeupPreference !== 'none') {
    const { error: wakeupError } = await supabaseAdmin.from('wakeup_requests').insert({
      registration_id: inserted.id,
      role_preference: data.wakeupPreference,
      consent_granted: true,
      status: 'active',
    });
    if (wakeupError) {
      console.error('Wake-up request insert failed:', wakeupError.code);
      const { error: rollbackError } = await supabaseAdmin
        .from('registrations')
        .delete()
        .eq('id', inserted.id);
      if (rollbackError) {
        console.error('Registration rollback failed:', rollbackError.code);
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
      console.error('Volunteer record insert failed:', volunteerError.code);
      const { error: rollbackError } = await supabaseAdmin
        .from('registrations')
        .delete()
        .eq('id', inserted.id);
      if (rollbackError) {
        console.error('Registration rollback failed:', rollbackError.code);
      }
      return { ok: false as const, errorCode: 'SERVER_ERROR' };
    }
  }

  return {
    ok: true as const,
    referenceId: inserted.reference_id,
  };
}
