'use server';

import { headers } from 'next/headers';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { feedbackSchema, type FeedbackInput } from '@/lib/validation/registration';

const feedbackWindow = new Map<string, { count: number; resetAt: number }>();

function checkFeedbackLimit(ip: string): boolean {
  const now = Date.now();
  const entry = feedbackWindow.get(ip);
  if (!entry || entry.resetAt < now) {
    feedbackWindow.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 5) return false;
  entry.count += 1;
  return true;
}

export async function submitFeedback(rawInput: FeedbackInput) {
  const headerStore = await headers();
  const ip = headerStore.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (!checkFeedbackLimit(ip)) {
    return { ok: false as const, errorCode: 'RATE_LIMITED' };
  }

  const parsed = feedbackSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false as const, errorCode: 'VALIDATION_ERROR' };
  }

  const supabaseAdmin = createSupabaseAdminClient();
  const d = parsed.data;

  const { error } = await supabaseAdmin.from('feedback').insert({
    category: d.category,
    is_anonymous: d.isAnonymous,
    sender_name: d.isAnonymous ? null : d.senderName || null,
    message: d.message,
    status: 'open',
  });

  if (error) {
    return { ok: false as const, errorCode: 'SERVER_ERROR' };
  }

  return { ok: true as const };
}
