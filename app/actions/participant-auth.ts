'use server';

import { cookies, headers } from 'next/headers';
import { redirect, unstable_rethrow } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import {
  createParticipantSession,
  participantSessionCookie,
  readParticipantSession,
} from '@/lib/auth/participant-session';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { AppLocale } from '@/lib/i18n/brand';
import { bdPhoneLookupValues, normalizeBdPhone } from '@/lib/phone';

export interface ParticipantConsentActionState {
  ok: boolean;
  error?: 'invalidInput' | 'consent';
}

const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const LOGIN_ATTEMPT_LIMIT = 5;
const LOGIN_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

function isLoginRateLimited(ipAddress: string, now: number) {
  const attempt = loginAttempts.get(ipAddress);
  if (!attempt) return false;
  if (attempt.resetAt <= now) {
    loginAttempts.delete(ipAddress);
    return false;
  }
  return attempt.count >= LOGIN_ATTEMPT_LIMIT;
}

function recordFailedLogin(ipAddress: string, now: number) {
  const attempt = loginAttempts.get(ipAddress);
  if (!attempt || attempt.resetAt <= now) {
    loginAttempts.set(ipAddress, {
      count: 1,
      resetAt: now + LOGIN_ATTEMPT_WINDOW_MS,
    });
    return;
  }
  attempt.count += 1;
}

export async function loginParticipant(input: unknown) {
  const requestHeaders = await headers();
  const ipAddress =
    requestHeaders.get('x-real-ip')?.trim() ||
    requestHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown';
  const now = Date.now();
  if (isLoginRateLimited(ipAddress, now)) {
    return { ok: false as const, error: 'rate_limited' as const };
  }

  if (
    typeof input !== 'object' ||
    input === null ||
    !('phoneNumber' in input) ||
    typeof input.phoneNumber !== 'string'
  ) {
    recordFailedLogin(ipAddress, now);
    return { ok: false as const, error: 'invalid_credentials' as const };
  }

  const phoneNumber = normalizeBdPhone(input.phoneNumber);
  if (!phoneNumber) {
    recordFailedLogin(ipAddress, now);
    return { ok: false as const, error: 'invalid_credentials' as const };
  }

  try {
    const supabase = createSupabaseAdminClient();
    const phoneVariants = bdPhoneLookupValues(phoneNumber);
    const { data: activeRegistration, error: activeError } = await supabase
      .from('registrations')
      .select('id')
      .in('phone_number', phoneVariants)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (activeError) {
      console.error('Participant login lookup failed:', {
        code: activeError.code,
        message: activeError.message,
      });
      recordFailedLogin(ipAddress, Date.now());
      return { ok: false as const, error: 'server_error' as const };
    }

    let registration = activeRegistration;
    if (!registration) {
      const { data: pendingRegistration, error: pendingError } = await supabase
        .from('registrations')
        .select('id')
        .in('phone_number', phoneVariants)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (pendingError) {
        console.error('Participant login lookup failed:', {
          code: pendingError.code,
          message: pendingError.message,
        });
        recordFailedLogin(ipAddress, Date.now());
        return { ok: false as const, error: 'server_error' as const };
      }
      registration = pendingRegistration;
    }

    if (!registration) {
      recordFailedLogin(ipAddress, Date.now());
      return { ok: false as const, error: 'invalid_credentials' as const };
    }

    const cookieStore = await cookies();
    cookieStore.set(
      participantSessionCookie.name,
      createParticipantSession(registration.id),
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        path: '/',
        maxAge: participantSessionCookie.maxAge,
      }
    );

    loginAttempts.delete(ipAddress);
    return { ok: true as const };
  } catch (error) {
    console.error('Unable to complete participant login:', error);
    recordFailedLogin(ipAddress, Date.now());
    return { ok: false as const, error: 'server_error' as const };
  }
}

export async function logoutParticipant(formData: FormData) {
  const rawLocale = String(formData.get('locale') ?? '');
  const locale: AppLocale =
    rawLocale === 'bn' || rawLocale === 'ar' ? rawLocale : 'en';
  const cookieStore = await cookies();
  cookieStore.delete(participantSessionCookie.name);
  redirect(`/${locale}/dashboard/login`);
}

export async function consentToBuddyMatch(
  _previousState: ParticipantConsentActionState,
  formData: FormData
): Promise<ParticipantConsentActionState> {
  const matchId = String(formData.get('matchId') ?? '');
  const rawLocale = String(formData.get('locale') ?? '');
  const locale: AppLocale =
    rawLocale === 'bn' || rawLocale === 'ar' ? rawLocale : 'en';
  let registrationId: string | null = null;
  try {
    const cookieStore = await cookies();
    registrationId = readParticipantSession(
      cookieStore.get(participantSessionCookie.name)?.value
    );
  } catch (error) {
    unstable_rethrow(error);
    console.error('Unable to verify participant match-consent session:', error);
  }

  if (!registrationId) redirect(`/${locale}/dashboard/login`);
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(matchId)) {
    return { ok: false, error: 'invalidInput' };
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: match, error: matchError } = await supabase
      .from('buddy_matches')
      .select('caller_registration_id, receiver_registration_id, status')
      .eq('id', matchId)
      .maybeSingle();

    if (matchError) {
      console.error('Unable to verify participant buddy match:', {
        code: matchError.code,
        message: matchError.message,
      });
      return { ok: false, error: 'consent' };
    }
    if (
      !match ||
      !['waiting', 'suggested', 'awaiting_consent'].includes(match.status) ||
      (match.caller_registration_id !== registrationId &&
        match.receiver_registration_id !== registrationId)
    ) {
      return { ok: false, error: 'invalidInput' };
    }

    const consentField =
      match.caller_registration_id === registrationId
        ? 'caller_consented'
        : 'receiver_consented';
    const { error: consentError } = await supabase
      .from('buddy_matches')
      .update({ [consentField]: true })
      .eq('id', matchId);

    if (consentError) {
      console.error('Unable to save participant buddy match consent:', {
        code: consentError.code,
        message: consentError.message,
      });
      return { ok: false, error: 'consent' };
    }

    revalidatePath(`/${locale}/dashboard`);
    redirect(`/${locale}/dashboard?section=buddy`);
  } catch (error) {
    unstable_rethrow(error);
    console.error('Unable to complete participant buddy consent:', error);
    return { ok: false, error: 'consent' };
  }
}
