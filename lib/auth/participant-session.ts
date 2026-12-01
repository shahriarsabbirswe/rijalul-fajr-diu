import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const SESSION_COOKIE_NAME = 'rf_participant_session';
const SESSION_TTL_SECONDS = 12 * 60 * 60;

interface ParticipantSessionPayload {
  registrationId: string;
  expiresAt: number;
}

function getSigningKey(): Buffer {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    throw new Error('Missing server-side participant session signing key.');
  }
  return createHash('sha256')
    .update(`rijalul-fajr-participant-session:${serviceRoleKey}`)
    .digest();
}

function sign(value: string): string {
  return createHmac('sha256', getSigningKey()).update(value).digest('base64url');
}

export function createParticipantSession(registrationId: string): string {
  const payload: ParticipantSessionPayload = {
    registrationId,
    expiresAt: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${encodedPayload}.${sign(encodedPayload)}`;
}

export function readParticipantSession(token: string | undefined): string | null {
  if (!token) return null;

  const [encodedPayload, providedSignature, ...extra] = token.split('.');
  if (!encodedPayload || !providedSignature || extra.length > 0) return null;

  const expectedSignature = Buffer.from(sign(encodedPayload));
  const actualSignature = Buffer.from(providedSignature);
  if (
    expectedSignature.length !== actualSignature.length ||
    !timingSafeEqual(expectedSignature, actualSignature)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as ParticipantSessionPayload;
    if (
      typeof payload.registrationId !== 'string' ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(payload.registrationId) ||
      !Number.isInteger(payload.expiresAt) ||
      payload.expiresAt <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return payload.registrationId;
  } catch {
    return null;
  }
}

export const participantSessionCookie = {
  name: SESSION_COOKIE_NAME,
  maxAge: SESSION_TTL_SECONDS,
} as const;
