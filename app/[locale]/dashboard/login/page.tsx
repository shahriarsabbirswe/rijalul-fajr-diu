import { cookies } from 'next/headers';
import { redirect, unstable_rethrow } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { AppLocale } from '@/lib/i18n/brand';
import { participantSessionCookie, readParticipantSession } from '@/lib/auth/participant-session';
import { ParticipantLoginForm } from './ParticipantLoginForm';

export default async function ParticipantLoginPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const typedLocale = locale as AppLocale;
  const t = await getTranslations({
    locale: typedLocale,
    namespace: 'participantLogin',
  });
  let registrationId: string | null = null;
  try {
    const cookieStore = await cookies();
    registrationId = readParticipantSession(
      cookieStore.get(participantSessionCookie.name)?.value
    );
  } catch (error) {
    unstable_rethrow(error);
    console.error('Unable to verify participant login-page session:', error);
  }

  if (registrationId) {
    redirect(`/${typedLocale}/dashboard`);
  }

  return (
    <main className="mx-auto max-w-xl px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold text-forest">{t('heading')}</h1>
        <p className="text-sm sm:text-base text-forest/80">{t('subtitle')}</p>
      </header>
      <ParticipantLoginForm locale={typedLocale} />
    </main>
  );
}
