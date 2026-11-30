'use server';

import { headers } from 'next/headers';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { registrationSchema, type RegistrationInput } from '@/lib/validation/registration';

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

export async function submitRegistration(rawInput: RegistrationInput) {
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

  const { data: setting } = await supabaseAdmin
    .from('site_settings')
    .select('value')
    .eq('key', 'registration_open')
    .single();

  if (setting?.value && (setting.value as { enabled?: boolean }).enabled === false) {
    return { ok: false as const, errorCode: 'REGISTRATION_CLOSED' };
  }

  const data = parsed.data;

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
      volunteer_interest:
        data.volunteerInterest || data.participationPreference !== 'regular',
      wakeup_preference: data.wakeupPreference,
      privacy_consent: true,
      wakeup_consent: data.wakeupPreference !== 'none' ? data.wakeupConsent : false,
      status: 'pending',
    })
    .select('id, reference_id')
    .single();

  if (error) {
    return { ok: false as const, errorCode: 'SERVER_ERROR' };
  }

  if (data.wakeupPreference !== 'none' && data.wakeupConsent) {
    await supabaseAdmin.from('wakeup_requests').insert({
      registration_id: inserted.id,
      role_preference: data.wakeupPreference,
      floor_number: data.floorNumber ?? null,
      consent_granted: true,
      status: 'active',
    });
  }

  if (data.volunteerInterest || data.participationPreference !== 'regular') {
    await supabaseAdmin.from('volunteers').insert({
      registration_id: inserted.id,
      is_active: true,
    });
  }

  return {
    ok: true as const,
    referenceId: inserted.reference_id,
  };
}
