import { cookies } from 'next/headers';
import { redirect, unstable_rethrow } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { AppLocale } from '@/lib/i18n/brand';
import { getDiuLocationLabel, RESIDENTIAL_HALL_CODES } from '@/lib/i18n/locations';
import {
  participantSessionCookie,
  readParticipantSession,
} from '@/lib/auth/participant-session';
import { logoutParticipant } from '@/app/actions/participant-auth';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { ParticipantDashboard } from '@/components/dashboard/ParticipantDashboard';

interface ParticipantPreference {
  participation_preference: 'caller' | 'receiver' | 'both';
  preferred_wakeup_time: string | null;
  preferred_contact_method: 'phone_call' | 'whatsapp' | 'in_person_room' | null;
  can_wake_in_person: boolean;
  availability_status: 'active' | 'paused' | 'withdrawn';
  max_assignees: number;
}

interface MatchRow {
  id: string;
  caller_registration_id: string;
  receiver_registration_id: string;
  status: string;
  scheduled_time: string | null;
  caller_consented: boolean;
  receiver_consented: boolean;
  approved_by: string | null;
}

interface RegistrationRow {
  id: string;
  reference_id: string;
  full_name: string;
  department: string;
  hall_id: string;
  floor_number: number | null;
  phone_number: string;
  privacy_consent: boolean;
  wakeup_consent: boolean;
}

interface RegistrationLocationRow {
  hall_block: 'A' | 'B' | 'C' | null;
  room_number: string | null;
}

interface HallRow {
  id: string;
  code: string;
}

type PreferenceRow = Omit<ParticipantPreference, 'can_wake_in_person'>;

interface PrayerTimesRow {
  fajr_start_time: string | null;
  fajr_jamaat_time: string | null;
  verification_status: string;
}

interface NotificationRow {
  id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
}

interface CounterpartRow {
  id: string;
  full_name: string;
  hall_id: string;
}

interface CounterpartPreferenceRow {
  registration_id: string;
  preferred_wakeup_time: string | null;
  preferred_contact_method: 'phone_call' | 'whatsapp' | 'in_person_room' | null;
}

interface ApprovedRoomDetailRow {
  id: string;
  hall_id: string;
  room_number: string | null;
  share_room_on_consent: boolean;
}

interface RoomConsentRow {
  hall_id: string;
  room_number: string;
  knocking_allowed: boolean;
}

interface ApprovedContactRow {
  id: string;
  phone_number: string;
}

interface DailyWakeupLogRow {
  match_id: string;
  call_status: string;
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

interface DashboardQueryError {
  code?: string;
  message: string;
}

async function loadDashboardQuery<T>(
  resource: string,
  query: () => PromiseLike<{
    data: T | null;
    error: DashboardQueryError | null;
  }>,
  fallback: T | null
): Promise<{ data: T | null; error: DashboardQueryError | null }> {
  try {
    const result = await query();
    if (result.error) {
      logDashboardQueryError(resource, result.error);
      return { data: fallback, error: result.error };
    }
    return { data: result.data ?? fallback, error: null };
  } catch (error) {
    unstable_rethrow(error);
    const message =
      error instanceof Error ? error.message : 'Unexpected dashboard query failure.';
    console.error(`Unable to load ${resource}:`, { message });
    return { data: fallback, error: { message } };
  }
}

function logDashboardQueryError(resource: string, error: DashboardQueryError | null) {
  if (!error) return;
  console.error(`Unable to load ${resource}:`, {
    code: error.code,
    message: error.message,
  });
}

function getDhakaDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: 'year' | 'month' | 'day') =>
    parts.find((value) => value.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export default async function ParticipantDashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ section?: string; notice?: string }>;
}) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const typedLocale = locale as AppLocale;
  const t = await getTranslations({
    locale: typedLocale,
    namespace: 'participantDashboard',
  });
  let registrationId: string | null = null;
  try {
    const cookieStore = await cookies();
    registrationId = readParticipantSession(
      cookieStore.get(participantSessionCookie.name)?.value
    );
  } catch (error) {
    unstable_rethrow(error);
    console.error('Unable to verify participant dashboard session:', error);
  }
  if (!registrationId) redirect(`/${typedLocale}/dashboard/login`);

  let supabase: ReturnType<typeof createSupabaseAdminClient>;
  try {
    supabase = createSupabaseAdminClient();
  } catch (error) {
    unstable_rethrow(error);
    console.error('Unable to initialize participant dashboard data access:', error);
    return (
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          {t('loadError')}
        </p>
      </main>
    );
  }

  const { data: registration, error: registrationError } =
    await loadDashboardQuery<RegistrationRow>(
      'participant registration',
      () =>
        supabase
          .from('registrations')
          .select(
            'id, reference_id, full_name, department, hall_id, floor_number, phone_number, privacy_consent, wakeup_consent'
          )
          .eq('id', registrationId)
          .maybeSingle(),
      null
    );

  if (registrationError || !registration) {
    logDashboardQueryError('participant registration', registrationError);
    if (!registrationError) {
      console.error('Participant session references a registration that no longer exists.');
    }
    return (
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          {t('loadError')}
        </p>
      </main>
    );
  }

  const { data: registrationLocation, error: registrationLocationError } =
    await loadDashboardQuery<RegistrationLocationRow>(
      'optional participant hall block and room details',
      () =>
        supabase
          .from('registrations')
          .select('hall_block, room_number')
          .eq('id', registrationId)
          .maybeSingle(),
      null
    );

  const [
    { data: hall, error: hallError },
    { data: preference, error: preferenceError },
    { data: wakeupCapability, error: wakeupCapabilityError },
    { data: callerMatches, error: callerMatchesError },
    { data: receiverMatches, error: receiverMatchesError },
    { data: halls, error: hallsError },
    { data: prayerTimes, error: prayerTimesError },
    { data: notifications, error: notificationsError },
  ] = await Promise.all([
    loadDashboardQuery<HallRow>(
      'participant hall',
      () => supabase.from('halls').select('id, code').eq('id', registration.hall_id).maybeSingle(),
      null
    ),
    loadDashboardQuery<PreferenceRow>(
      'participant preferences',
      () =>
        supabase
          .from('participant_wakeup_preferences')
          .select(
            'participation_preference, preferred_wakeup_time, preferred_contact_method, availability_status, max_assignees'
          )
          .eq('registration_id', registrationId)
          .maybeSingle(),
      null
    ),
    loadDashboardQuery<{ can_wake_in_person: boolean }>(
      'optional in-person caller capability',
      () =>
        supabase
          .from('participant_wakeup_preferences')
          .select('can_wake_in_person')
          .eq('registration_id', registrationId)
          .maybeSingle(),
      null
    ),
    loadDashboardQuery<MatchRow[]>(
      'caller matches',
      () =>
        supabase
          .from('buddy_matches')
          .select(
            'id, caller_registration_id, receiver_registration_id, status, scheduled_time, caller_consented, receiver_consented, approved_by'
          )
          .eq('caller_registration_id', registrationId),
      []
    ),
    loadDashboardQuery<MatchRow[]>(
      'receiver matches',
      () =>
        supabase
          .from('buddy_matches')
          .select(
            'id, caller_registration_id, receiver_registration_id, status, scheduled_time, caller_consented, receiver_consented, approved_by'
          )
          .eq('receiver_registration_id', registrationId),
      []
    ),
    loadDashboardQuery<HallRow[]>(
      'available halls',
      () =>
        supabase
          .from('halls')
          .select('id, code')
          .in('code', [...RESIDENTIAL_HALL_CODES])
          .eq('location_kind', 'residential_hall')
          .eq('is_active', true)
          .order('code'),
      []
    ),
    loadDashboardQuery<PrayerTimesRow>(
      'prayer times',
      () =>
        supabase
          .from('prayer_times')
          .select('fajr_start_time, fajr_jamaat_time, verification_status, updated_at')
          .eq('hall_id', registration.hall_id)
          .maybeSingle(),
      null
    ),
    loadDashboardQuery<NotificationRow[]>(
      'participant notifications',
      () =>
        supabase
          .from('participant_notifications')
          .select('id, title, message, type, is_read, created_at')
          .eq('registration_id', registrationId)
          .order('created_at', { ascending: false })
          .limit(30),
      []
    ),
  ]);

  let unreadNotificationsCount: number | null = 0;
  let unreadNotificationsError: DashboardQueryError | null = null;
  try {
    const { count, error } = await supabase
      .from('participant_notifications')
      .select('id', { count: 'exact', head: true })
      .eq('registration_id', registrationId)
      .eq('is_read', false);
    unreadNotificationsCount = count;
    unreadNotificationsError = error;
  } catch (error) {
    unstable_rethrow(error);
    const message =
      error instanceof Error ? error.message : 'Unexpected unread-count query failure.';
    unreadNotificationsError = { message };
    console.error('Unable to load unread notification count:', { message });
  }

  const loadErrors = [
    { resource: 'optional participant hall and room details', error: registrationLocationError },
    { resource: 'participant hall', error: hallError },
    { resource: 'participant preferences', error: preferenceError },
    { resource: 'optional in-person caller capability', error: wakeupCapabilityError },
    { resource: 'caller matches', error: callerMatchesError },
    { resource: 'receiver matches', error: receiverMatchesError },
    { resource: 'available halls', error: hallsError },
    { resource: 'prayer times', error: prayerTimesError },
    { resource: 'participant notifications', error: notificationsError },
    { resource: 'unread notification count', error: unreadNotificationsError },
  ].filter(({ error }) => error !== null);
  if (loadErrors.length > 0) {
    console.error(
      'Unable to load all participant dashboard details:',
      loadErrors.map(({ resource, error }) => ({
        resource,
        code: error?.code,
        message: error?.message,
      }))
    );
  }

  const participantPreference = preference
    ? ({
        ...preference,
        can_wake_in_person: wakeupCapability?.can_wake_in_person ?? false,
      } as ParticipantPreference)
    : null;
  const matches: MatchView[] = [
    ...((callerMatches ?? []) as MatchRow[]).map((match) => ({
      id: match.id,
      role: 'caller' as const,
      status: match.status,
      scheduledTime: match.scheduled_time,
      participantConsented: match.status === 'active' || match.caller_consented,
      otherConsented: match.status === 'active' || match.receiver_consented,
      mutuallyConsented:
        match.status === 'active' ||
        (match.caller_consented && match.receiver_consented),
      adminApproved: match.status === 'active' || Boolean(match.approved_by),
      counterpart: null,
      callStatus: 'pending',
    })),
    ...((receiverMatches ?? []) as MatchRow[]).map((match) => ({
      id: match.id,
      role: 'receiver' as const,
      status: match.status,
      scheduledTime: match.scheduled_time,
      participantConsented: match.status === 'active' || match.receiver_consented,
      otherConsented: match.status === 'active' || match.caller_consented,
      mutuallyConsented:
        match.status === 'active' ||
        (match.caller_consented && match.receiver_consented),
      adminApproved: match.status === 'active' || Boolean(match.approved_by),
      counterpart: null,
      callStatus: 'pending',
    })),
  ];

  const mutuallyConsentedMatches = matches.filter(
    (match) =>
      match.mutuallyConsented &&
      !['completed', 'cancelled'].includes(match.status)
  );
  const counterpartIds = [
    ...new Set(
      mutuallyConsentedMatches.map((match) => {
        const row = [...((callerMatches ?? []) as MatchRow[]), ...((receiverMatches ?? []) as MatchRow[])]
          .find((candidate) => candidate.id === match.id);
        return match.role === 'caller'
          ? row?.receiver_registration_id
          : row?.caller_registration_id;
      }).filter((id): id is string => Boolean(id))
    ),
  ];

  const [
    { data: counterparts, error: counterpartsError },
    { data: counterpartPreferences, error: counterpartPreferencesError },
  ] = counterpartIds.length > 0
    ? await Promise.all([
        loadDashboardQuery<CounterpartRow[]>(
          'matched participants',
          () =>
            supabase
              .from('registrations')
              .select('id, full_name, hall_id')
              .in('id', counterpartIds),
          []
        ),
        loadDashboardQuery<CounterpartPreferenceRow[]>(
          'matched participant preferences',
          () =>
            supabase
              .from('participant_wakeup_preferences')
              .select('registration_id, preferred_wakeup_time, preferred_contact_method')
              .in('registration_id', counterpartIds),
          []
        ),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];

  loadErrors.push(
    ...[
      { resource: 'matched participants', error: counterpartsError },
      { resource: 'matched participant preferences', error: counterpartPreferencesError },
    ].filter(({ error }) => error !== null)
  );

  const counterpartHallIds = [
    ...new Set((counterparts ?? []).map((counterpart) => counterpart.hall_id)),
  ];
  const { data: counterpartHalls, error: counterpartHallsError } =
    counterpartHallIds.length > 0
      ? await loadDashboardQuery<HallRow[]>(
          'matched participant locations',
          () =>
            supabase
              .from('halls')
              .select('id, code')
              .in('id', counterpartHallIds),
          []
        )
      : { data: [], error: null };
  if (counterpartHallsError) {
    loadErrors.push({ resource: 'matched participant locations', error: counterpartHallsError });
  }

  const approvedReceiverIds = matches
    .filter(
      (match) =>
        match.role === 'caller' &&
        match.status === 'active' &&
        match.mutuallyConsented &&
        match.adminApproved
    )
    .map((match) => {
      const row = ((callerMatches ?? []) as MatchRow[]).find(
        (candidate) => candidate.id === match.id
      );
      return row?.receiver_registration_id;
    })
    .filter((id): id is string => Boolean(id));
  const approvedCounterpartIds = [
    ...new Set(
      matches
        .filter(
          (match) =>
            match.status === 'active' &&
            match.mutuallyConsented &&
            match.adminApproved
        )
        .map((match) => {
          const row = [...((callerMatches ?? []) as MatchRow[]), ...((receiverMatches ?? []) as MatchRow[])]
            .find((candidate) => candidate.id === match.id);
          return match.role === 'caller'
            ? row?.receiver_registration_id
            : row?.caller_registration_id;
        })
        .filter((id): id is string => Boolean(id))
    ),
  ];
  const { data: approvedRoomDetails, error: approvedRoomDetailsError } =
    approvedCounterpartIds.length > 0
      ? await loadDashboardQuery<ApprovedRoomDetailRow[]>(
          'consented room details',
          () =>
            supabase
              .from('registrations')
              .select('id, hall_id, room_number, share_room_on_consent')
              .in('id', approvedCounterpartIds),
          []
        )
      : { data: [], error: null };
  if (approvedRoomDetailsError) {
    loadErrors.push({ resource: 'consented room details', error: approvedRoomDetailsError });
  }
  const roomNumbers = [
    ...new Set(
      (approvedRoomDetails ?? [])
        .filter((item) => item.share_room_on_consent && item.room_number)
        .map((item) => item.room_number)
        .filter((roomNumber): roomNumber is string => Boolean(roomNumber))
    ),
  ];
  const roomHallIds = [
    ...new Set(
      (approvedRoomDetails ?? [])
        .filter((item) => item.share_room_on_consent && item.room_number)
        .map((item) => item.hall_id)
    ),
  ];
  const { data: roomConsents, error: roomConsentsError } =
    roomNumbers.length > 0 && roomHallIds.length > 0
      ? await loadDashboardQuery<RoomConsentRow[]>(
          'room-knocking consent',
          () =>
            supabase
              .from('room_consents')
              .select('hall_id, room_number, knocking_allowed')
              .in('hall_id', roomHallIds)
              .in('room_number', roomNumbers),
          []
        )
      : { data: [], error: null };
  if (roomConsentsError) {
    loadErrors.push({ resource: 'room-knocking consent', error: roomConsentsError });
  }
  const allowedRoomKeys = new Set(
    (roomConsents ?? [])
      .filter((item) => item.knocking_allowed)
      .map((item) => `${item.hall_id}:${item.room_number}`)
  );
  const roomDetailsById = new Map(
    (approvedRoomDetails ?? []).map((item) => [
      item.id,
      item.share_room_on_consent &&
      item.room_number &&
      allowedRoomKeys.has(`${item.hall_id}:${item.room_number}`)
        ? item.room_number
        : null,
    ])
  );
  const { data: approvedContacts, error: approvedContactsError } =
    approvedReceiverIds.length > 0
      ? await loadDashboardQuery<ApprovedContactRow[]>(
          'approved contact details',
          () =>
            supabase
              .from('registrations')
              .select('id, phone_number')
              .in('id', approvedReceiverIds),
          []
        )
      : { data: [], error: null };
  if (approvedContactsError) {
    loadErrors.push({ resource: 'approved contact details', error: approvedContactsError });
  }

  const contactById = new Map(
    (approvedContacts ?? []).map((contact) => [contact.id, contact.phone_number])
  );
  const registrationById = new Map(
    (counterparts ?? []).map((counterpart) => [counterpart.id, counterpart])
  );
  const preferenceById = new Map(
    (counterpartPreferences ?? []).map((item) => [item.registration_id, item])
  );
  const hallById = new Map(
    (counterpartHalls ?? []).map((counterpartHall) => [
      counterpartHall.id,
      counterpartHall.code,
    ])
  );

  for (const match of matches) {
    if (!match.mutuallyConsented) continue;
    const row = [...((callerMatches ?? []) as MatchRow[]), ...((receiverMatches ?? []) as MatchRow[])]
      .find((candidate) => candidate.id === match.id);
    const counterpartId =
      match.role === 'caller'
        ? row?.receiver_registration_id
        : row?.caller_registration_id;
    const counterpart = counterpartId ? registrationById.get(counterpartId) : null;
    if (!counterpart) continue;
    const counterpartPreference = preferenceById.get(counterpart.id);

    match.counterpart = {
      name: counterpart.full_name,
      location: getDiuLocationLabel(
        hallById.get(counterpart.hall_id) ?? '',
        typedLocale
      ),
      wakeupTime: counterpartPreference?.preferred_wakeup_time ?? null,
      contactMethod:
        counterpartPreference?.preferred_contact_method ?? null,
      phoneNumber:
        match.role === 'caller' &&
        match.status === 'active' &&
        match.adminApproved
          ? contactById.get(counterpart.id) ?? null
          : null,
      roomNumber:
        match.status === 'active' && match.adminApproved
          ? roomDetailsById.get(counterpart.id) ?? null
          : null,
    };
  }

  const dailyMatchIds = matches
    .filter(
      (match) =>
        match.status === 'active' &&
        match.mutuallyConsented &&
        match.adminApproved
    )
    .map((match) => match.id);
  const { data: dailyLogs, error: dailyLogsError } =
    dailyMatchIds.length > 0
      ? await loadDashboardQuery<DailyWakeupLogRow[]>(
          'participant daily Wake-Up status',
          () =>
            supabase
              .from('daily_wakeup_logs')
              .select('match_id, call_status')
              .in('match_id', dailyMatchIds)
              .eq('schedule_date', getDhakaDate()),
          []
        )
      : { data: [], error: null };
  if (dailyLogsError) {
    loadErrors.push({ resource: 'daily Wake-Up logs', error: dailyLogsError });
  }

  const callStatusByMatchId = new Map(
    (dailyLogs ?? []).map((log) => [log.match_id, log.call_status])
  );
  for (const match of matches) {
    match.callStatus = callStatusByMatchId.get(match.id) ?? 'pending';
  }

  const preferenceNotice =
    query.notice === 'in_person_kept'
      ? 'inPersonKept'
      : query.notice === 'in_person_reassigned'
        ? 'inPersonReassigned'
        : query.notice === 'in_person_queued'
          ? 'inPersonQueued'
          : null;

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 sm:py-10">
      {loadErrors.length > 0 && (
        <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          {t('detailsLoadWarning')}
        </p>
      )}
      <ParticipantDashboard
        locale={typedLocale}
        initialSection={query.section ?? 'overview'}
        preferenceNotice={preferenceNotice}
        registration={{
          referenceId: registration.reference_id,
          name: registration.full_name,
          department: registration.department,
          location: getDiuLocationLabel(hall?.code ?? '', typedLocale),
          hallId: registration.hall_id,
          hallBlock: registrationLocation?.hall_block ?? null,
          phoneNumber: registration.phone_number,
          roomNumber: registrationLocation?.room_number ?? null,
          floorNumber: registration.floor_number,
          privacyConsent: registration.privacy_consent,
          wakeupConsent: registration.wakeup_consent,
        }}
        preference={participantPreference}
        matches={matches}
        halls={(halls ?? []).map((item) => ({
          id: item.id,
          code: item.code,
          label: getDiuLocationLabel(item.code, typedLocale),
        }))}
        prayerTimes={prayerTimes ?? null}
        notifications={notifications ?? []}
        unreadNotificationsCount={unreadNotificationsCount ?? 0}
        logoutAction={logoutParticipant}
      />
    </main>
  );
}