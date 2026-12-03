'use client';

import { useActionState, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { AppLocale } from '@/lib/i18n/brand';
import {
  consentToBuddyMatch,
  logoutParticipant,
  type ParticipantConsentActionState,
} from '@/app/actions/participant-auth';
import {
  markParticipantNotificationRead,
  setParticipantAvailability,
  updateDailyCallStatus,
  updateParticipantPreferences,
  withdrawParticipantWakeup,
  type ParticipantActionState,
} from '@/app/actions/participant-dashboard';
import { BuddyChangeRequestDialog } from '@/components/dashboard/BuddyChangeRequestDialog';

interface ParticipantPreference {
  participation_preference: 'caller' | 'receiver' | 'both';
  preferred_wakeup_time: string | null;
  preferred_contact_method: 'phone_call' | 'whatsapp' | 'in_person_room' | null;
  can_wake_in_person: boolean;
  availability_status: 'active' | 'paused' | 'withdrawn';
  max_assignees: number;
}

interface MatchView {
  id: string;
  role: 'caller' | 'receiver';
  status: string;
  scheduledTime: string | null;
  participantConsented: boolean;
  otherConsented: boolean;
  mutuallyConsented: boolean;
  adminApproved: boolean;
  counterpart: {
    name: string;
    location: string;
    wakeupTime: string | null;
    contactMethod: 'phone_call' | 'whatsapp' | 'in_person_room' | null;
    phoneNumber: string | null;
    roomNumber: string | null;
  } | null;
  callStatus: string;
}

interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
}

interface ParticipantDashboardProps {
  locale: AppLocale;
  initialSection: string;
  preferenceNotice: 'inPersonKept' | 'inPersonReassigned' | 'inPersonQueued' | null;
  registration: {
    referenceId: string;
    name: string;
    department: string;
    location: string;
    hallId: string;
    hallBlock: 'A' | 'B' | 'C' | null;
    phoneNumber: string;
    floorNumber: number | null;
    roomNumber: string | null;
    privacyConsent: boolean;
    wakeupConsent: boolean;
  };
  preference: ParticipantPreference | null;
  matches: MatchView[];
  halls: { id: string; code: string; label: string }[];
  prayerTimes: {
    fajr_start_time: string | null;
    fajr_jamaat_time: string | null;
    verification_status: string;
  } | null;
  notifications: Notification[];
  unreadNotificationsCount: number;
  logoutAction: typeof logoutParticipant;
}

const sectionNames = [
  'overview',
  'buddy',
  'needToWake',
  'willWake',
  'schedule',
  'notifications',
  'preferences',
  'privacy',
] as const;
type DashboardSection = (typeof sectionNames)[number];

function timeText(value: string | null | undefined, notSet: string) {
  return value ? value.slice(0, 5) : notSet;
}

function parseTimeToMinutes(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(value.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function formatMinutesAsTime(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hours = String(Math.floor(normalized / 60)).padStart(2, '0');
  const minutes = String(normalized % 60).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function getDhakaNowMinutes(): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return (hour % 24) * 60 + minute;
}

function getFajrCallWindowInfo(
  prayerTimes: {
    fajr_start_time: string | null;
    fajr_jamaat_time: string | null;
  } | null,
  fallbackScheduledTime?: string | null
) {
  const endMinutes =
    parseTimeToMinutes(prayerTimes?.fajr_start_time) ??
    parseTimeToMinutes(prayerTimes?.fajr_jamaat_time) ??
    parseTimeToMinutes(fallbackScheduledTime);

  if (endMinutes === null) {
    return { isOpen: false, windowLabel: null as string | null };
  }

  const startMinutes = endMinutes - 30;
  const nowMinutes = getDhakaNowMinutes();
  const isOpen =
    startMinutes >= 0
      ? nowMinutes >= startMinutes && nowMinutes < endMinutes
      : nowMinutes >= startMinutes + 1440 || nowMinutes < endMinutes;

  return {
    isOpen,
    windowLabel: `${formatMinutesAsTime(startMinutes)} – ${formatMinutesAsTime(endMinutes)}`,
  };
}

function StatusLabel({ status }: { status: string }) {
  const t = useTranslations('participantDashboard');
  const labels: Record<string, string> = {
    waiting: t('status.waiting'),
    suggested: t('status.suggested'),
    awaiting_consent: t('status.awaiting_consent'),
    active: t('status.active'),
    paused: t('status.paused'),
    completed: t('status.completed'),
    cancelled: t('status.cancelled'),
    pending: t('callStatus.pending'),
    called: t('callStatus.called'),
    answered: t('callStatus.answered'),
    no_answer: t('callStatus.no_answer'),
  };

  return <span>{labels[status] ?? status}</span>;
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 border-b border-parchment-border py-3 last:border-0 sm:flex-row sm:justify-between sm:gap-4">
      <dt className="text-sm text-forest/70">{label}</dt>
      <dd className="break-words text-sm font-semibold text-forest sm:text-end">{value}</dd>
    </div>
  );
}

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-parchment-border bg-white p-5 shadow-sm sm:p-7">
      <h2 className="text-lg font-bold text-forest">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function contactHref(
  phoneNumber: string,
  method: 'phone_call' | 'whatsapp' | 'in_person_room' | null
) {
  if (method === 'whatsapp') {
    const digits = phoneNumber.replace(/\D/g, '');
    const international = digits.startsWith('0') ? `88${digits.slice(1)}` : digits;
    return `https://wa.me/${international}`;
  }
  return `tel:${phoneNumber}`;
}

export function ParticipantDashboard({
  locale,
  initialSection,
  preferenceNotice,
  registration,
  preference,
  matches,
  halls,
  prayerTimes,
  notifications,
  unreadNotificationsCount,
  logoutAction,
}: ParticipantDashboardProps) {
  const t = useTranslations('participantDashboard');
  const [, setClockTick] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setClockTick((tick) => tick + 1), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const [consentState, consentAction, consentPending] = useActionState<
    ParticipantConsentActionState,
    FormData
  >(consentToBuddyMatch, { ok: true });
  const [callStatusState, callStatusAction, callStatusPending] = useActionState<
    ParticipantActionState,
    FormData
  >(updateDailyCallStatus, { ok: true });
  const [notificationState, notificationAction, notificationPending] =
    useActionState<ParticipantActionState, FormData>(
      markParticipantNotificationRead,
      { ok: true }
    );
  const [preferencesState, preferencesAction, preferencesPending] =
    useActionState<ParticipantActionState, FormData>(
      updateParticipantPreferences,
      { ok: true }
    );
  const [availabilityState, availabilityAction, availabilityPending] =
    useActionState<ParticipantActionState, FormData>(
      setParticipantAvailability,
      { ok: true }
    );
  const [withdrawState, withdrawAction, withdrawPending] = useActionState<
    ParticipantActionState,
    FormData
  >(withdrawParticipantWakeup, { ok: true });
  const [activeSection, setActiveSection] = useState<DashboardSection>(
    sectionNames.includes(initialSection as DashboardSection)
      ? (initialSection as DashboardSection)
      : 'overview'
  );
  const [selectedContactMethod, setSelectedContactMethod] = useState<
    '' | 'phone_call' | 'whatsapp' | 'in_person_room'
  >(preference?.preferred_contact_method ?? '');
  const [participationPreference, setParticipationPreference] = useState<
    '' | 'caller' | 'receiver' | 'both'
  >(preference?.participation_preference ?? '');
  const [canWakeInPerson, setCanWakeInPerson] = useState(
    preference?.can_wake_in_person ?? false
  );
  const [hallBlock, setHallBlock] = useState(registration?.hallBlock ?? '');
  const [floorNumber, setFloorNumber] = useState(
    registration.floorNumber ? String(registration.floorNumber) : ''
  );
  const [roomNumber, setRoomNumber] = useState(registration?.roomNumber ?? '');
  const openMatches = matches.filter(
    (match) => !['completed', 'cancelled'].includes(match.status)
  );
  const callerMatches = openMatches.filter((match) => match.role === 'caller');
  const receiverMatches = openMatches.filter((match) => match.role === 'receiver');
  const activeMatches = matches.filter(
    (match) =>
      match.status === 'active' &&
      match.mutuallyConsented &&
      match.adminApproved
  );
  const callWindow = getFajrCallWindowInfo(prayerTimes, matches[0]?.scheduledTime);

  const sectionLabel = (section: DashboardSection) =>
    section === 'overview'
      ? t('sections.overview')
      : section === 'buddy'
        ? t('sections.buddy')
        : section === 'needToWake'
          ? t('sections.needToWake')
          : section === 'willWake'
            ? t('sections.willWake')
            : section === 'schedule'
              ? t('sections.schedule')
              : section === 'notifications'
                ? t('sections.notifications')
                : section === 'preferences'
                  ? t('sections.preferences')
                  : t('sections.privacy');
  const locationForForm =
    halls.some((hall) => hall.id === registration.hallId)
      ? registration.hallId
      : '';
  const renderRoomDisclosure = (match: MatchView) => {
    if (match.counterpart?.contactMethod !== 'in_person_room') return null;
    const roomNumber = match.counterpart?.roomNumber;
    return roomNumber ? (
      <InfoRow label={t('roomNumber')} value={roomNumber} />
    ) : (
      <div className="mt-3 break-words rounded-lg bg-parchment p-3 text-xs text-forest/75">
        {t('roomKnockingUnavailable')}
      </div>
    );
  };

  const renderCallActionBar = (match: MatchView) => {
    if (match.role !== 'caller' || !match.counterpart?.phoneNumber) return null;
    const windowInfo = getFajrCallWindowInfo(prayerTimes, match.scheduledTime);
    const isWhatsApp = match.counterpart.contactMethod === 'whatsapp';
    const buttonText = isWhatsApp ? t('people.messageOnWhatsApp') : t('people.call');

    return (
      <div className="mt-4 flex flex-col gap-2 rounded-xl border border-parchment-border bg-parchment/60 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            dir="ltr"
            className="inline-flex min-h-10 items-center rounded-lg border border-parchment-border bg-white px-3 text-sm font-bold text-forest"
          >
            {match.counterpart.phoneNumber}
          </span>
          {windowInfo.isOpen ? (
            <a
              href={contactHref(
                match.counterpart.phoneNumber,
                match.counterpart.contactMethod
              )}
              {...(isWhatsApp ? { target: '_blank', rel: 'noreferrer' } : {})}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-gold hover:bg-forest-light"
            >
              {buttonText}
            </a>
          ) : (
            <button
              type="button"
              disabled
              aria-disabled="true"
              className="inline-flex min-h-11 cursor-not-allowed items-center justify-center rounded-lg bg-forest/25 px-4 py-2 text-sm font-semibold text-forest/60"
            >
              {buttonText}
            </button>
          )}
        </div>
        {windowInfo.windowLabel && (
          <p className="text-xs text-forest/75" dir="ltr">
            {windowInfo.isOpen
              ? `Call active now (${windowInfo.windowLabel} Asia/Dhaka)`
              : `Call button unlocks 30 min before Fajr (${windowInfo.windowLabel} Asia/Dhaka)`}
          </p>
        )}
      </div>
    );
  };

  const renderMatchSummary = (match: MatchView) => (
    <article key={match.id} className="rounded-xl border border-parchment-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-forest">
          <StatusLabel status={match.status} />
        </p>
        {callWindow.windowLabel && (
          <p className="text-sm text-forest/70" dir="ltr">
            {t('scheduledTime')}: {callWindow.windowLabel}
          </p>
        )}
      </div>
      {match.counterpart && (
        <dl className="mt-3">
          <InfoRow label={t('counterpartName')} value={match.counterpart.name} />
          <InfoRow label={t('location')} value={match.counterpart.location} />
          <InfoRow
            label={t('approvedContactMethod')}
            value={
              match.counterpart.contactMethod
                ? t(`contactMethod.${match.counterpart.contactMethod}`)
                : t('notSet')
            }
          />
          {renderRoomDisclosure(match)}
        </dl>
      )}
      {renderCallActionBar(match)}
      {!match.mutuallyConsented && (
        <p className="mt-3 text-sm text-forest/75">{t('match.otherConsentPending')}</p>
      )}
      {match.mutuallyConsented && !match.adminApproved && (
        <p className="mt-3 text-sm text-forest/75">{t('match.adminApprovalPending')}</p>
      )}
      {!match.participantConsented &&
        ['waiting', 'suggested', 'awaiting_consent'].includes(match.status) && (
          <form action={consentAction} className="mt-3">
            <input type="hidden" name="matchId" value={match.id} />
            <input type="hidden" name="locale" value={locale} />
            {consentState.error && (
              <p role="alert" className="mb-2 text-sm text-red-800">
                {t(`actionErrors.${consentState.error}`)}
              </p>
            )}
            <button
              type="submit"
              disabled={consentPending}
              className="rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-gold hover:bg-forest-light"
            >
              {t('match.consentToMatch')}
            </button>
          </form>
        )}
      {!['completed', 'cancelled'].includes(match.status) && (
        <div className="mt-3">
          <BuddyChangeRequestDialog
            locale={locale}
            matchId={match.id}
            title={t('match.changeRequestTitle')}
            reasonLabel={t('match.changeRequestReason')}
            submitLabel={t('match.changeRequestSubmit')}
            cancelLabel={t('match.cancel')}
            successLabel={t('match.changeRequestSent')}
            pendingLabel={t('match.changeRequestPending')}
            errorLabel={t('match.changeRequestError')}
          />
        </div>
      )}
    </article>
  );

  const renderPeerList = (items: MatchView[], role: 'caller' | 'receiver') => {
    if (items.length === 0) {
      return <p className="text-sm text-forest/75">{t('people.noAssignments')}</p>;
    }

    return (
      <div className="space-y-3">
        {items.map((match) => (
          <article key={match.id} className="rounded-xl border border-parchment-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-forest">
                <StatusLabel status={match.status} />
              </p>
              {callWindow.windowLabel && (
                <p className="text-sm text-forest/70" dir="ltr">
                  {t('scheduledTime')}: {callWindow.windowLabel}
                </p>
              )}
            </div>
            {!match.counterpart ? (
              <p className="mt-3 text-sm text-forest/75">{t('people.detailsAfterConsent')}</p>
            ) : (
              <dl className="mt-3">
                <InfoRow label={t('counterpartName')} value={match.counterpart.name} />
                <InfoRow label={t('location')} value={match.counterpart.location} />
                <InfoRow
                  label={t('approvedContactMethod')}
                  value={
                    match.counterpart.contactMethod
                      ? t(`contactMethod.${match.counterpart.contactMethod}`)
                      : t('notSet')
                  }
                />
                {renderRoomDisclosure(match)}
              </dl>
            )}
            {role === 'caller' && renderCallActionBar(match)}
          </article>
        ))}
      </div>
    );
  };

  return (
    <div dir={locale === 'ar' ? 'rtl' : 'ltr'} className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold text-forest">{t('heading')}</h1>
          <p className="max-w-3xl text-sm text-forest/80 sm:text-base">{t('subtitle')}</p>
        </div>
        <form action={logoutAction}>
          <input type="hidden" name="locale" value={locale} />
          <button
            type="submit"
            className="min-h-11 rounded-xl border border-parchment-border px-4 py-2 text-sm font-semibold text-forest hover:bg-white"
          >
            {t('signOut')}
          </button>
        </form>
      </header>

      <nav
        aria-label={t('sectionNavigation')}
        className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8"
      >
        {sectionNames.map((section) => (
          <button
            key={section}
            type="button"
            aria-pressed={activeSection === section}
            onClick={() => setActiveSection(section)}
            className={`min-h-11 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${
              activeSection === section
                ? 'border-forest bg-forest text-gold'
                : 'border-parchment-border bg-white text-forest hover:bg-parchment'
            }`}
          >
            <span>{sectionLabel(section)}</span>
            {section === 'notifications' && unreadNotificationsCount > 0 && (
              <span className="ms-1 inline-flex min-w-5 items-center justify-center rounded-full bg-gold px-1 text-xs text-forest">
                {unreadNotificationsCount}
              </span>
            )}
          </button>
        ))}
      </nav>

      <div
        role="region"
        id="dashboard-panel"
        aria-label={sectionLabel(activeSection)}
        className="space-y-5"
      >
        {activeSection === 'overview' && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                [t('overview.peopleNeedToWake'), String(callerMatches.length)],
                [t('overview.peopleWillWakeMe'), String(receiverMatches.length)],
                [t('schedule.fajrStart'), timeText(prayerTimes?.fajr_start_time, t('notSet'))],
                [
                  t('availabilityStatus'),
                  preference
                    ? t(`status.${preference.availability_status}`)
                    : t('notSet'),
                ],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-parchment-border bg-white p-4">
                  <p className="text-sm text-forest/70">{label}</p>
                  <p className="mt-2 break-words text-lg font-bold text-forest">{value}</p>
                </div>
              ))}
            </div>
            <Card title={t('overview.profileTitle')}>
              <dl>
                <InfoRow label={t('referenceId')} value={registration.referenceId} />
                <InfoRow label={t('fullName')} value={registration.name} />
                <InfoRow label={t('department')} value={registration.department} />
                <InfoRow label={t('location')} value={registration.location} />
                <InfoRow label={t('phoneNumber')} value={registration.phoneNumber} />
                <InfoRow
                  label={t('preferences.hallBlock')}
                  value={registration?.hallBlock ?? t('notSet')}
                />
                <InfoRow label={t('floorNumber')} value={registration.floorNumber ? String(registration.floorNumber) : t('notSet')} />
                <InfoRow
                  label={t('preferredContactMethod')}
                  value={
                    preference?.preferred_contact_method
                      ? t(`contactMethod.${preference.preferred_contact_method}`)
                      : t('notSet')
                  }
                />
                {preference?.preferred_contact_method === 'in_person_room' && (
                  <InfoRow
                    label={t('roomNumber')}
                    value={registration?.roomNumber || t('notSet')}
                  />
                )}
                <InfoRow
                  label={t('wakeupPreference')}
                  value={
                    preference?.participation_preference
                      ? t(`status.${preference.participation_preference}`)
                      : t('notSet')
                  }
                />
                <InfoRow
                  label={t('maxAssignees')}
                  value={preference ? String(preference.max_assignees) : t('notSet')}
                />
              </dl>
            </Card>
            <Card title={t('overview.buddySummary')}>
              {openMatches.length === 0 ? (
                <p className="text-sm text-forest/75">{t('match.noMatches')}</p>
              ) : (
                <div className="space-y-3">{openMatches.map(renderMatchSummary)}</div>
              )}
            </Card>
          </>
        )}

        {activeSection === 'buddy' && (
          <Card title={t('sections.buddy')}>
            {matches.length === 0 ? (
              <p className="text-sm text-forest/75">{t('match.noMatches')}</p>
            ) : (
              <div className="space-y-3">{matches.map(renderMatchSummary)}</div>
            )}
          </Card>
        )}

        {activeSection === 'needToWake' && (
          <Card title={t('sections.needToWake')}>
            {preference?.participation_preference === 'receiver' ? (
              <p className="text-sm text-forest/75">{t('people.notApplicable')}</p>
            ) : (
              renderPeerList(callerMatches, 'caller')
            )}
          </Card>
        )}

        {activeSection === 'willWake' && (
          <Card title={t('sections.willWake')}>
            {preference?.participation_preference === 'caller' ? (
              <p className="text-sm text-forest/75">{t('people.notApplicable')}</p>
            ) : (
              renderPeerList(receiverMatches, 'receiver')
            )}
          </Card>
        )}

        {activeSection === 'schedule' && (
          <div className="space-y-5">
            <Card title={t('schedule.heading')}>
              <dl>
                <InfoRow
                  label={t('schedule.fajrStart')}
                  value={timeText(prayerTimes?.fajr_start_time, t('schedule.timesUnavailable'))}
                />
                <InfoRow
                  label={t('schedule.fajrJamaat')}
                  value={timeText(prayerTimes?.fajr_jamaat_time, t('schedule.timesUnavailable'))}
                />
                <InfoRow
                  label={t('scheduledTime')}
                  value={callWindow.windowLabel ?? t('schedule.timesUnavailable')}
                />
                <InfoRow label={t('schedule.timezone')} value="Asia/Dhaka" />
                <InfoRow
                  label={t('schedule.verification')}
                  value={
                    prayerTimes?.verification_status === 'verified'
                      ? t('schedule.verified')
                      : t('schedule.unverified')
                  }
                />
              </dl>
              <p className="mt-3 rounded-lg bg-parchment p-3 text-sm text-forest/80">
                {t('schedule.reminderPreserved')}
              </p>
            </Card>
            <Card title={t('schedule.todayStatus')}>
              {activeMatches.length === 0 ? (
                <p className="text-sm text-forest/75">{t('schedule.noSchedule')}</p>
              ) : (
                <div className="space-y-3">
                  {activeMatches.map((match) => (
                    <article key={match.id} className="rounded-xl border border-parchment-border p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-forest">
                          {match.counterpart?.name ?? t('schedule.approvedMatch')}
                        </p>
                        <p className="text-sm text-forest/70">
                          {t('schedule.callStatus')}: <StatusLabel status={match.callStatus} />
                        </p>
                      </div>
                      {callWindow.windowLabel && (
                        <p className="mt-2 text-sm text-forest/70" dir="ltr">
                          {t('scheduledTime')}: {callWindow.windowLabel}
                        </p>
                      )}
                      {match.counterpart?.contactMethod && (
                        <dl className="mt-2">
                          <InfoRow
                            label={t('approvedContactMethod')}
                            value={t(`contactMethod.${match.counterpart.contactMethod}`)}
                          />
                          {renderRoomDisclosure(match)}
                        </dl>
                      )}
                      {renderCallActionBar(match)}
                      {match.role === 'caller' ? (
                        <form action={callStatusAction} className="mt-3 flex flex-wrap items-center gap-2">
                          <input type="hidden" name="locale" value={locale} />
                          <input type="hidden" name="matchId" value={match.id} />
                          {callStatusState.error && (
                            <p role="alert" className="w-full text-sm text-red-800">
                              {t(`actionErrors.${callStatusState.error}`)}
                            </p>
                          )}
                          <label className="sr-only" htmlFor={`call-status-${match.id}`}>
                            {t('people.updateCallStatus')}
                          </label>
                          <select
                            id={`call-status-${match.id}`}
                            name="callStatus"
                            defaultValue={match.callStatus}
                            className="min-h-11 min-w-44 rounded-lg border border-parchment-border bg-white px-3 text-sm"
                          >
                            {['pending', 'called', 'answered', 'no_answer', 'completed'].map((status) => (
                              <option key={status} value={status}>{t(`callStatus.${status}`)}</option>
                            ))}
                          </select>
                          <button
                            type="submit"
                            disabled={callStatusPending}
                            className="min-h-11 rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-gold hover:bg-forest-light"
                          >
                            {t('people.saveCallStatus')}
                          </button>
                        </form>
                      ) : (
                        <p className="mt-2 text-xs text-forest/70">{t('schedule.callerUpdatesStatus')}</p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}

        {activeSection === 'notifications' && (
          <Card title={t('sections.notifications')}>
            {notifications.length === 0 ? (
              <p className="text-sm text-forest/75">{t('notifications.empty')}</p>
            ) : (
              <ul className="space-y-3">
                {notifications.map((notification) => (
                  <li
                    key={notification.id}
                    className={`rounded-xl border p-4 ${
                      notification.is_read
                        ? 'border-parchment-border bg-white'
                        : 'border-gold/60 bg-parchment'
                    }`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <h3 className="break-words font-semibold text-forest">{notification.title}</h3>
                        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-forest/80">
                          {notification.message}
                        </p>
                        <p className="mt-2 text-xs text-forest/60" dir="ltr">
                          {new Date(notification.created_at).toLocaleString(locale)}
                        </p>
                      </div>
                      {!notification.is_read && (
                        <form action={notificationAction}>
                          <input type="hidden" name="locale" value={locale} />
                          <input type="hidden" name="notificationId" value={notification.id} />
                          {notificationState.error && (
                            <p role="alert" className="mb-2 text-sm text-red-800">
                              {t(`actionErrors.${notificationState.error}`)}
                            </p>
                          )}
                          <button
                            type="submit"
                            disabled={notificationPending}
                            className="min-h-11 rounded-lg border border-forest px-3 py-2 text-sm font-semibold text-forest hover:bg-white"
                          >
                            {t('notifications.markRead')}
                          </button>
                        </form>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {activeSection === 'preferences' && (
          <div className="space-y-5">
            {preferenceNotice && (
              <p role="status" className="rounded-xl border border-gold/60 bg-gold/10 p-4 text-sm text-forest">
                {t(`preferences.${preferenceNotice}`)}
              </p>
            )}
            <Card title={t('preferences.heading')}>
              <form action={preferencesAction} className="grid gap-4 sm:grid-cols-2">
                <input type="hidden" name="locale" value={locale} />
                {preferencesState.error && (
                  <p role="alert" className="text-sm text-red-800 sm:col-span-2">
                    {t(`actionErrors.${preferencesState.error}`)}
                  </p>
                )}
                <label className="space-y-1 text-sm font-medium text-forest">
                  <span>{t('preferences.role')}</span>
                  <select
                    name="participationPreference"
                    required
                    value={participationPreference}
                    onChange={(event) => {
                      const nextPreference = event.target.value as
                        | ''
                        | 'caller'
                        | 'receiver'
                        | 'both';
                      setParticipationPreference(nextPreference);
                      if (nextPreference === 'receiver') {
                        setCanWakeInPerson(false);
                      } else if (selectedContactMethod === 'in_person_room') {
                        setCanWakeInPerson(true);
                      }
                    }}
                    className="min-h-11 w-full rounded-lg border border-parchment-border bg-white px-3"
                  >
                    <option value="" disabled>{t('preferences.choose')}</option>
                    <option value="caller">{t('status.caller')}</option>
                    <option value="receiver">{t('status.receiver')}</option>
                    <option value="both">{t('status.both')}</option>
                  </select>
                </label>
                <label className="space-y-1 text-sm font-medium text-forest">
                  <span>{t('preferences.contactMethod')}</span>
                  <select
                    name="preferredContactMethod"
                    required
                    value={selectedContactMethod}
                    onChange={(event) => {
                      const nextMethod = event.target.value as
                        | ''
                        | 'phone_call'
                        | 'whatsapp'
                        | 'in_person_room';
                      setSelectedContactMethod(nextMethod);
                      if (
                        nextMethod === 'in_person_room' &&
                        participationPreference !== 'receiver'
                      ) {
                        setCanWakeInPerson(true);
                      }
                    }}
                    className="min-h-11 w-full rounded-lg border border-parchment-border bg-white px-3"
                  >
                    <option value="" disabled>{t('preferences.choose')}</option>
                    <option value="phone_call">{t('contactMethod.phone_call')}</option>
                    <option value="whatsapp">{t('contactMethod.whatsapp')}</option>
                    <option value="in_person_room">{t('contactMethod.in_person_room')}</option>
                  </select>
                </label>
                <label className="space-y-1 text-sm font-medium text-forest">
                  <span>{t('preferences.hallBlock')}</span>
                  <select
                    name="hallBlock"
                    required
                    value={hallBlock}
                    onChange={(event) => setHallBlock(event.target.value)}
                    className="min-h-11 w-full rounded-lg border border-parchment-border bg-white px-3"
                  >
                    <option value="" disabled>{t('preferences.choose')}</option>
                    <option value="A">A</option>
                    <option value="B">B</option>
                    <option value="C">C</option>
                  </select>
                </label>
                <label className="space-y-1 text-sm font-medium text-forest">
                  <span>{t('preferences.floorNumber')}</span>
                  <input
                    type="number"
                    name="floorNumber"
                    required
                    min="1"
                    max="25"
                    step="1"
                    value={floorNumber}
                    onChange={(event) => setFloorNumber(event.target.value)}
                    className="min-h-11 w-full rounded-lg border border-parchment-border bg-white px-3"
                  />
                </label>
                <label className="space-y-1 text-sm font-medium text-forest">
                  <span>{t('preferences.roomNumber')}</span>
                  <input
                    type="text"
                    name="roomNumber"
                    required
                    maxLength={20}
                    value={roomNumber}
                    onChange={(event) => setRoomNumber(event.target.value)}
                    className="min-h-11 w-full rounded-lg border border-parchment-border bg-white px-3"
                  />
                  {selectedContactMethod === 'in_person_room' && (
                    <span className="block text-xs font-normal text-forest/70">
                      {t('preferences.roomSharingNote')}
                    </span>
                  )}
                </label>
                {(participationPreference === 'caller' ||
                  participationPreference === 'both') && (
                  <label className="flex items-start gap-2 text-sm text-forest sm:col-span-2">
                    <input
                      type="checkbox"
                      name="canWakeInPerson"
                      checked={canWakeInPerson}
                      onChange={(event) => setCanWakeInPerson(event.target.checked)}
                      className="mt-1"
                    />
                    <span>
                      {t('preferences.canWakeInPerson')}
                      <span className="mt-1 block text-xs font-normal text-forest/70">
                        {t('preferences.canWakeInPersonHelp')}
                      </span>
                    </span>
                  </label>
                )}
                <label className="space-y-1 text-sm font-medium text-forest">
                  <span>{t('preferences.location')}</span>
                  <select
                    name="hallId"
                    required
                    defaultValue={locationForForm}
                    className="min-h-11 w-full rounded-lg border border-parchment-border bg-white px-3"
                  >
                    <option value="" disabled>{t('preferences.choose')}</option>
                    {halls.map((hall) => (
                      <option key={hall.id} value={hall.id}>{hall.label}</option>
                    ))}
                  </select>
                </label>
                <p className="text-sm text-forest/70 sm:col-span-2">
                  {t('preferences.residentialOnly')}
                </p>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={
                      preferencesPending ||
                      preference?.availability_status === 'withdrawn'
                    }
                    className="min-h-11 rounded-lg bg-forest px-5 py-2 text-sm font-semibold text-gold hover:bg-forest-light disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {t('preferences.save')}
                  </button>
                </div>
              </form>
            </Card>

            <Card title={t('preferences.availability')}>
              <p className="mb-4 text-sm text-forest/75">
                {t(`status.${preference?.availability_status ?? 'withdrawn'}`)}
              </p>
              {preference?.availability_status !== 'withdrawn' && (
                <form action={availabilityAction}>
                  <input type="hidden" name="locale" value={locale} />
                  <input
                    type="hidden"
                    name="availability"
                    value={preference?.availability_status === 'paused' ? 'active' : 'paused'}
                  />
                  {availabilityState.error && (
                    <p role="alert" className="mb-2 text-sm text-red-800">
                      {t(`actionErrors.${availabilityState.error}`)}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={availabilityPending}
                    className="min-h-11 rounded-lg border border-forest px-4 py-2 text-sm font-semibold text-forest hover:bg-parchment"
                  >
                    {preference?.availability_status === 'paused'
                      ? t('preferences.resume')
                      : t('preferences.pause')}
                  </button>
                </form>
              )}
              {preference?.availability_status === 'withdrawn' && (
                <p className="text-sm text-forest/70">{t('preferences.withdrawn')}</p>
              )}
            </Card>
          </div>
        )}

        {activeSection === 'privacy' && (
          <Card title={t('privacy.heading')}>
            <dl>
              <InfoRow
                label={t('privacy.registrationConsent')}
                value={registration.privacyConsent ? t('privacy.consented') : t('privacy.notConsented')}
              />
              <InfoRow
                label={t('privacy.wakeupConsent')}
                value={registration.wakeupConsent ? t('privacy.consented') : t('privacy.notConsented')}
              />
              <InfoRow
                label={t('availabilityStatus')}
                value={
                  preference
                    ? t(`status.${preference.availability_status}`)
                    : t('status.withdrawn')
                }
              />
            </dl>
            <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4">
              <h3 className="font-semibold text-red-950">{t('privacy.withdrawTitle')}</h3>
              <p className="mt-2 text-sm text-red-900">{t('privacy.withdrawBody')}</p>
              {preference?.availability_status !== 'withdrawn' && (
                <details className="mt-4">
                  <summary className="min-h-11 w-fit cursor-pointer rounded-lg bg-red-800 px-4 py-3 text-sm font-semibold text-white hover:bg-red-900">
                    {t('privacy.withdrawButton')}
                  </summary>
                  <p className="mt-3 text-sm text-red-900">{t('privacy.confirmBody')}</p>
                  <form action={withdrawAction} className="mt-3">
                    <input type="hidden" name="locale" value={locale} />
                    {withdrawState.error && (
                      <p role="alert" className="mb-2 text-sm text-red-800">
                        {t(`actionErrors.${withdrawState.error}`)}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={withdrawPending}
                      className="min-h-11 rounded-lg border border-red-800 px-4 py-2 text-sm font-semibold text-red-950 hover:bg-white"
                    >
                      {t('privacy.confirmWithdraw')}
                    </button>
                  </form>
                </details>
              )}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}