import Link from 'next/link';
import { cookies } from 'next/headers';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { requireAdminRole, MODULE_PERMISSIONS } from '@/lib/permissions/rbac';
import {
  createBuddyMatch,
  deleteBuddyMatchAdmin,
  deleteParticipantAdmin,
  rejectSuggestedBuddyMatch,
  resolveBuddyChangeRequest,
  runAutoBuddyMatch,
  signOutAdmin,
  updateBuddyMatchAdmin,
  updateBuddyMatchStatus,
  updateParticipantAdmin,
  upsertRoomConsent,
} from '@/app/actions/admin-actions';
import { AdminDataModule, type AdminModuleRow } from '@/components/admin/AdminDataModule';
import { AdminLanguageSwitcher } from '@/components/admin/AdminLanguageSwitcher';
import { ConfirmDeleteButton } from '@/components/admin/ConfirmDeleteButton';
import { TimetableManager } from '@/components/admin/TimetableManager';
import { getAdminLocale, getAdminMessages } from '@/lib/i18n/admin';
import {
  DIU_LOCATION_CODES,
  getDiuLocationLabel,
  sortDiuLocations,
} from '@/lib/i18n/locations';


type WakeupParticipant = {
  id: string;
  full_name: string;
  hall_id: string;
  hall_block: 'A' | 'B' | 'C' | null;
  floor_number: number | null;
  room_number: string | null;
  preferred_locale: string;
  participation_preference: 'caller' | 'receiver' | 'both';
  preferred_wakeup_time: string | null;
  preferred_contact_method: 'phone_call' | 'whatsapp' | 'in_person_room' | null;
  can_wake_in_person: boolean;
  availability_status: 'active' | 'paused' | 'withdrawn';
  max_assignees: number;
};

type BuddyMatch = {
  id: string;
  caller_registration_id: string;
  receiver_registration_id: string;
  hall_id: string;
  status: string;
  caller_consented: boolean;
  receiver_consented: boolean;
  scheduled_time: string | null;
};

type BuddyChangeRequest = {
  id: string;
  registration_id: string;
  match_id: string | null;
  hall_id: string | null;
  reason: string;
  priority: 'normal' | 'high';
  status: string;
};

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ location?: string; preference?: string; q?: string }>;
}) {
  const locale = getAdminLocale((await cookies()).get('admin_locale')?.value);
  const messages = getAdminMessages(locale);
  const roleLabels: Record<string, string> = messages.dashboard.roles;
  const valueLabels: Record<string, string> = messages.values;
  const admin = await requireAdminRole([
    'super_admin',
    'diu_wide_coordinator',
    'coordinator',
    'hall_coordinator',
    'central_mosque_coordinator',
    'wakeup_coordinator',
    'content_manager',
  ]);
  const {
    location: requestedLocationCode,
    preference: requestedPreference,
    q: requestedSearch,
  } = await searchParams;
  const supabase = await createSupabaseServerClient();
  const canViewModule = (module: string) =>
    MODULE_PERMISSIONS[module]?.includes(admin.role) ?? false;
  const canManageWakeup = canViewModule('wakeup');
  const canManagePrayer = canViewModule('prayer_times');

  const loadRows = async <T,>(
    module: string,
    query: () => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
  ): Promise<T[]> => {
    if (!canViewModule(module)) return [];
    const { data, error } = await query();
    if (error) throw new Error(`Unable to load ${module}: ${error.message}`);
    return data ?? [];
  };
  const loadCount = async (
    module: string,
    query: () => PromiseLike<{ count: number | null; error: { message: string } | null }>
  ): Promise<number | null> => {
    if (!canViewModule(module)) return null;
    const { count, error } = await query();
    if (error) throw new Error(`Unable to load ${module} count: ${error.message}`);
    return count ?? 0;
  };

  const [
    totalRegistrations,
    activeParticipants,
    activeWakeupRequests,
    activeMatches,
    activeActivityCount,
    publishedEventCount,
    openFeedbackCount,
    activeVolunteerCount,
    halls,
    timetableRows,
    roomConsents,
    wakeupParticipants,
    matches,
    participantRows,
    registrationRows,
    activityRows,
    eventRows,
    announcementRows,
    volunteerRows,
    feedbackRows,
    settingRows,
  ] = await Promise.all([
    loadCount('registrations', () => {
      if (admin.role === 'hall_coordinator' && !admin.assignedHallId) {
        return Promise.resolve({ count: 0, error: null });
      }
      let query = supabase.from('registrations').select('*', { count: 'exact', head: true });
      if (admin.role === 'hall_coordinator') query = query.eq('hall_id', admin.assignedHallId!);
      return query;
    }),
    loadCount('participants', () => {
      if (admin.role === 'hall_coordinator' && !admin.assignedHallId) {
        return Promise.resolve({ count: 0, error: null });
      }
      let query = supabase
        .from('registrations')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'active');
      if (admin.role === 'hall_coordinator') query = query.eq('hall_id', admin.assignedHallId!);
      return query;
    }),
    loadCount('wakeup', () => {
      if (admin.role === 'hall_coordinator' && !admin.assignedHallId) {
        return Promise.resolve({ count: 0, error: null });
      }
      let query = supabase
        .from('wakeup_requests')
        .select('id, registrations!inner(hall_id)', { count: 'exact', head: true })
        .eq('status', 'active');
      if (admin.role === 'hall_coordinator') {
        query = query.eq('registrations.hall_id', admin.assignedHallId!);
      }
      return query;
    }),
    loadCount('wakeup', () => {
      if (admin.role === 'hall_coordinator' && !admin.assignedHallId) {
        return Promise.resolve({ count: 0, error: null });
      }
      let query = supabase
        .from('buddy_matches')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'active');
      if (admin.role === 'hall_coordinator') query = query.eq('hall_id', admin.assignedHallId!);
      return query;
    }),
    loadCount('activities', () => supabase.from('activities').select('*', { count: 'exact', head: true }).eq('is_published', true)),
    loadCount('events', () => supabase.from('events').select('*', { count: 'exact', head: true }).eq('is_published', true)),
    loadCount('feedback', () => supabase.from('feedback').select('*', { count: 'exact', head: true }).eq('status', 'open')),
    loadCount('volunteers', () => supabase.from('volunteers').select('*', { count: 'exact', head: true }).eq('is_active', true)),
    loadRows('overview', () =>
      supabase
        .from('halls')
        .select('id, code, location_kind, launch_status, is_active')
        .in('code', [...DIU_LOCATION_CODES])
        .eq('is_active', true)
        .order('code')
    ),
    loadRows('prayer_times', () => supabase.from('prayer_times').select('*')),
    loadRows('room_consent', () => supabase.from('room_consents').select('*').order('room_number', { ascending: true })),
    loadRows('wakeup', async () => {
      if (admin.role === 'hall_coordinator' && !admin.assignedHallId) {
        return { data: [], error: null };
      }
      let query = supabase
        .from('registrations')
        .select(
          'id, full_name, hall_id, hall_block, floor_number, room_number, preferred_locale, wakeup_consent, status, participant_wakeup_preferences!inner(participation_preference, preferred_wakeup_time, preferred_contact_method, can_wake_in_person, availability_status, max_assignees), wakeup_requests!inner(registration_id)'
        )
        .eq('wakeup_consent', true)
        .in('status', ['pending', 'active'])
        .eq('wakeup_requests.consent_granted', true);
      if (admin.role === 'hall_coordinator') {
        query = query.eq('hall_id', admin.assignedHallId!);
      }
      return query;
    }),
    loadRows('wakeup', async () => {
      if (admin.role === 'hall_coordinator' && !admin.assignedHallId) {
        return { data: [], error: null };
      }
      let query = supabase
        .from('buddy_matches')
        .select(
          'id, caller_registration_id, receiver_registration_id, hall_id, status, caller_consented, receiver_consented, scheduled_time'
        )
        .order('created_at', { ascending: false });
      if (admin.role === 'hall_coordinator') {
        query = query.eq('hall_id', admin.assignedHallId!);
      }
      return query;
    }),
    loadRows('participants', () => {
      if (admin.role === 'hall_coordinator' && !admin.assignedHallId) {
        return Promise.resolve({ data: [], error: null });
      }
      let query = supabase
        .from('registrations')
        .select('id, full_name, department, hall_id, status')
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(25);
      if (admin.role === 'hall_coordinator' && admin.assignedHallId) {
        query = query.eq('hall_id', admin.assignedHallId);
      }
      return query;
    }),
    loadRows('registrations', () => {
      if (admin.role === 'hall_coordinator' && !admin.assignedHallId) {
        return Promise.resolve({ data: [], error: null });
      }
      let query = supabase
        .from('registrations')
        .select('id, reference_id, full_name, department, hall_id, status, created_at')
        .order('created_at', { ascending: false })
        .limit(25);
      if (admin.role === 'hall_coordinator' && admin.assignedHallId) {
        query = query.eq('hall_id', admin.assignedHallId);
      }
      return query;
    }),
    loadRows('activities', () =>
      supabase
        .from('activities')
        .select('id, slug, category, status, title_en, title_bn, title_ar, is_published, display_order')
        .order('display_order', { ascending: true })
        .limit(50)
    ),
    loadRows('events', () =>
      supabase
        .from('events')
        .select('id, title_en, title_bn, title_ar, status, event_date, is_published')
        .order('event_date', { ascending: true })
        .limit(25)
    ),
    loadRows('announcements', () =>
      supabase
        .from('announcements')
        .select('id, title_en, title_bn, title_ar, is_pinned, is_published, created_at')
        .order('created_at', { ascending: false })
        .limit(25)
    ),
    loadRows('volunteers', () =>
      supabase
        .from('volunteers')
        .select('id, registration_id, assigned_role, floor_responsibility, is_active')
        .order('created_at', { ascending: false })
        .limit(25)
    ),
    loadRows('feedback', () =>
      supabase
        .from('feedback')
        .select('id, category, sender_name, message, status, created_at')
        .order('created_at', { ascending: false })
        .limit(25)
    ),
    loadRows('settings', () =>
      supabase.from('site_settings').select('key, value, updated_at').order('key', { ascending: true })
    ),
  ]);

  const authorizedHalls = halls.filter(
    (hall) =>
      admin.role !== 'hall_coordinator' ||
      (admin.assignedHallId !== null && hall.id === admin.assignedHallId)
  );
  const orderedHalls = sortDiuLocations(authorizedHalls);
  const selectedLocationCode = orderedHalls.some((hall) => hall.code === requestedLocationCode)
    ? requestedLocationCode!
    : orderedHalls.find((hall) => hall.code === 'YKSG-2')?.code ?? orderedHalls[0]?.code ?? '';
  const selectedHallId = orderedHalls.find((hall) => hall.code === selectedLocationCode)?.id ?? '';
  const selectedLocationIsResidential =
    orderedHalls.find((hall) => hall.id === selectedHallId)?.location_kind === 'residential_hall';
  const selectedLocationIsActive =
    orderedHalls.find((hall) => hall.id === selectedHallId)?.launch_status === 'active';
  const selectedRoomConsents = roomConsents.filter(
    (consent) => consent.hall_id === selectedHallId
  );
  const hallById = new Map(orderedHalls.map((hall) => [hall.id, hall]));
  const participants = wakeupParticipants.flatMap((participant) =>
    (Array.isArray(participant.participant_wakeup_preferences) ? participant.participant_wakeup_preferences : participant.participant_wakeup_preferences ? [participant.participant_wakeup_preferences] : []).map((preference) => ({
      id: participant.id,
      full_name: participant.full_name,
      hall_id: participant.hall_id,
      hall_block: participant.hall_block,
      floor_number: participant.floor_number,
      room_number: participant.room_number,
      preferred_locale: participant.preferred_locale,
      ...preference,
    }))
  ) as WakeupParticipant[];
  const buddyMatches = matches as BuddyMatch[];
  const participantById = new Map(participants.map((participant) => [participant.id, participant]));
  const callers = participants.filter(
    (participant) =>
      participant.participation_preference === 'caller' ||
      participant.participation_preference === 'both'
  );
  const seekers = participants.filter(
    (participant) =>
      participant.participation_preference === 'receiver' ||
      participant.participation_preference === 'both'
  );
  const assignedCountByCaller = new Map<string, number>();
  for (const match of buddyMatches) {
    if (['waiting', 'suggested', 'awaiting_consent', 'active', 'paused'].includes(match.status)) {
      assignedCountByCaller.set(
        match.caller_registration_id,
        (assignedCountByCaller.get(match.caller_registration_id) ?? 0) + 1
      );
    }
  }
  const openMatches = buddyMatches.filter(
    (match) =>
      match.hall_id === selectedHallId &&
      ['waiting', 'suggested', 'awaiting_consent', 'active', 'paused'].includes(match.status)
  );
  const participantSearch = (requestedSearch ?? '').trim().toLocaleLowerCase();
  const filteredParticipants = participants.filter((participant) => {
    const preferenceMatches =
      !requestedPreference ||
      !['caller', 'receiver', 'both'].includes(requestedPreference) ||
      participant.participation_preference === requestedPreference;
    const searchMatches =
      !participantSearch ||
      participant.full_name.toLocaleLowerCase().includes(participantSearch);
    return participant.hall_id === selectedHallId && preferenceMatches && searchMatches;
  });
  const filteredParticipantIds = new Set(filteredParticipants.map((participant) => participant.id));
  const filteredCallers = callers.filter(
    (participant) =>
      filteredParticipantIds.has(participant.id) &&
      participant.availability_status === 'active' &&
      (assignedCountByCaller.get(participant.id) ?? 0) < participant.max_assignees
  );
  const assignedReceiverIds = new Set(
    openMatches
      .filter((match) => match.hall_id === selectedHallId)
      .map((match) => match.receiver_registration_id)
  );
  const filteredReceivers = seekers.filter(
    (participant) =>
      filteredParticipantIds.has(participant.id) &&
      participant.availability_status === 'active' &&
      !assignedReceiverIds.has(participant.id)
  );
  const selectedMatches = buddyMatches.filter(
    (match) =>
      match.hall_id === selectedHallId &&
      (filteredParticipantIds.has(match.caller_registration_id) ||
        filteredParticipantIds.has(match.receiver_registration_id))
  );
  const unmatchedCount = participants.filter(
    (participant) =>
      participant.hall_id === selectedHallId &&
      participant.availability_status === 'active' &&
      !openMatches.some(
        (match) =>
          match.caller_registration_id === participant.id ||
          match.receiver_registration_id === participant.id
      )
  ).length;
  const selectedMatchIds = buddyMatches
    .filter((match) => match.hall_id === selectedHallId)
    .map((match) => match.id);
  const [hallChangeRequests, matchChangeRequests] = await Promise.all([
    selectedHallId
      ? loadRows('wakeup', () =>
          supabase
            .from('buddy_change_requests')
            .select('id, registration_id, match_id, hall_id, reason, priority, status')
            .eq('status', 'pending')
            .eq('hall_id', selectedHallId)
            .order('priority', { ascending: true })
            .order('created_at', { ascending: false })
        )
      : Promise.resolve([] as BuddyChangeRequest[]),
    selectedMatchIds.length
      ? loadRows('wakeup', () =>
          supabase
            .from('buddy_change_requests')
            .select('id, registration_id, match_id, hall_id, reason, priority, status')
            .eq('status', 'pending')
            .in('match_id', selectedMatchIds)
            .order('priority', { ascending: true })
            .order('created_at', { ascending: false })
        )
      : Promise.resolve([] as BuddyChangeRequest[]),
  ]);
  const changeRequests = [
    ...new Map(
      [...hallChangeRequests, ...matchChangeRequests].map((request) => [
        request.id,
        request,
      ])
    ).values(),
  ];
  const wakeupStats = [
    { label: messages.wakeup.totalParticipants, value: participants.filter((p) => p.hall_id === selectedHallId).length },
    { label: messages.wakeup.callers, value: participants.filter((p) => p.hall_id === selectedHallId && p.participation_preference === 'caller').length },
    { label: messages.wakeup.seekers, value: participants.filter((p) => p.hall_id === selectedHallId && p.participation_preference === 'receiver').length },
    { label: messages.wakeup.both, value: participants.filter((p) => p.hall_id === selectedHallId && p.participation_preference === 'both').length },
    { label: messages.wakeup.activeMatches, value: buddyMatches.filter((m) => m.hall_id === selectedHallId && m.status === 'active').length },
    { label: messages.wakeup.unmatched, value: unmatchedCount },
    { label: messages.wakeup.pendingApprovals, value: buddyMatches.filter((m) => m.hall_id === selectedHallId && ['suggested', 'awaiting_consent'].includes(m.status)).length },
    { label: messages.wakeup.pausedParticipants, value: participants.filter((p) => p.hall_id === selectedHallId && p.availability_status === 'paused').length },
  ];

  const overviewCards = [
    canViewModule('registrations')
      ? { label: messages.dashboard.cards.totalRegistrations, value: totalRegistrations ?? 0 }
      : null,
    canViewModule('participants')
      ? { label: messages.dashboard.cards.activeParticipants, value: activeParticipants ?? 0 }
      : null,
    canViewModule('wakeup')
      ? { label: messages.dashboard.cards.activeWakeupRequests, value: activeWakeupRequests ?? 0 }
      : null,
    canViewModule('wakeup')
      ? { label: messages.dashboard.cards.activeMatches, value: activeMatches ?? 0 }
      : null,
    canViewModule('activities')
      ? { label: messages.dashboard.cards.publishedActivities, value: activeActivityCount ?? 0 }
      : null,
    canViewModule('events')
      ? { label: messages.dashboard.cards.publishedEvents, value: publishedEventCount ?? 0 }
      : null,
    canViewModule('feedback')
      ? { label: messages.dashboard.cards.openFeedback, value: openFeedbackCount ?? 0 }
      : null,
    canViewModule('volunteers')
      ? { label: messages.dashboard.cards.activeVolunteers, value: activeVolunteerCount ?? 0 }
      : null,
  ].filter((card): card is { label: string; value: number } => card !== null);

  const participantModuleRows: AdminModuleRow[] = participantRows.map((participant) => ({
    id: participant.id,
    name: participant.full_name,
    department: participant.department,
    location: hallById.get(participant.hall_id)?.code ?? '—',
    status: participant.status,
  }));
  const registrationModuleRows: AdminModuleRow[] = registrationRows.map((registration) => ({
    id: registration.id,
    reference: registration.reference_id,
    name: registration.full_name,
    department: registration.department,
    location: hallById.get(registration.hall_id)?.code ?? '—',
    status: registration.status,
    created: registration.created_at,
  }));
  const activityModuleRows: AdminModuleRow[] = activityRows.map((activity) => ({
    id: activity.id,
    title: locale === 'bn' ? activity.title_bn : activity.title_en,
    category: activity.category,
    status: activity.status,
    published: activity.is_published,
  }));
  const eventModuleRows: AdminModuleRow[] = eventRows.map((event) => ({
    id: event.id,
    title: locale === 'bn' ? event.title_bn : event.title_en,
    date: event.event_date,
    status: event.status,
    published: event.is_published,
  }));
  const announcementModuleRows: AdminModuleRow[] = announcementRows.map((announcement) => ({
    id: announcement.id,
    title: locale === 'bn' ? announcement.title_bn : announcement.title_en,
    pinned: announcement.is_pinned,
    published: announcement.is_published,
    created: announcement.created_at,
  }));
  const volunteerModuleRows: AdminModuleRow[] = volunteerRows.map((volunteer) => ({
    id: volunteer.id,
    registration: volunteer.registration_id,
    role: roleLabels[volunteer.assigned_role] ?? volunteer.assigned_role,
    floor: volunteer.floor_responsibility,
    active: volunteer.is_active,
  }));
  const feedbackModuleRows: AdminModuleRow[] = feedbackRows.map((feedback) => ({
    id: feedback.id,
    category: feedback.category,
    sender: feedback.sender_name,
    message: feedback.message,
    status: feedback.status,
    created: feedback.created_at,
  }));
  const settingsModuleRows: AdminModuleRow[] = settingRows.map((setting) => ({
    id: setting.key,
    key: setting.key,
    value: JSON.stringify(setting.value) ?? '—',
    updated: setting.updated_at,
  }));
  const reportModuleRows: AdminModuleRow[] = [
    { id: 'registrations', metric: messages.dashboard.cards.totalRegistrations, value: totalRegistrations ?? 0 },
    { id: 'participants', metric: messages.dashboard.cards.activeParticipants, value: activeParticipants ?? 0 },
    { id: 'wakeups', metric: messages.dashboard.cards.activeWakeupRequests, value: activeWakeupRequests ?? 0 },
    { id: 'matches', metric: messages.dashboard.cards.activeMatches, value: activeMatches ?? 0 },
    { id: 'activities', metric: messages.dashboard.cards.publishedActivities, value: activeActivityCount ?? 0 },
    { id: 'events', metric: messages.dashboard.cards.publishedEvents, value: publishedEventCount ?? 0 },
    { id: 'feedback', metric: messages.dashboard.cards.openFeedback, value: openFeedbackCount ?? 0 },
    { id: 'volunteers', metric: messages.dashboard.cards.activeVolunteers, value: activeVolunteerCount ?? 0 },
  ];
  const dataModuleLabels = {
    emptyLabel: messages.common.noRecords,
    yesLabel: messages.common.yes,
    noLabel: messages.common.no,
    valueTranslations: valueLabels,
  };

  return (
    <div className="min-h-screen bg-parchment text-forest">
      <header className="bg-forest text-parchment border-b border-gold/30 px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-gold">
            {roleLabels[admin.role] ?? admin.role}
          </p>
          <h1 className="text-lg font-bold">{messages.dashboard.title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <AdminLanguageSwitcher locale={locale} messages={messages.locale} />
          <Link href={`/${locale}`} className="text-xs font-semibold text-gold hover:underline">
            {messages.dashboard.publicWebsite}
          </Link>
          <form action={signOutAdmin}>
            <button type="submit" className="rounded-lg border border-gold/40 px-3 py-1.5 text-xs font-bold text-gold hover:bg-forest-light">
              {messages.dashboard.signOut}
            </button>
          </form>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-8 space-y-8">
        <section aria-labelledby="overview-heading" className="space-y-4">
          <h2 id="overview-heading" className="text-lg font-bold text-forest">{messages.dashboard.overview}</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {overviewCards.map((card) => (
              <div key={card.label} className="rounded-2xl bg-white border border-parchment-border p-5">
                <p className="text-xs text-forest/70">{card.label}</p>
                <p className="text-2xl font-bold mt-1">{card.value}</p>
              </div>
            ))}
          </div>
        </section>

        <details className="rounded-2xl bg-white border border-parchment-border p-6">
          <summary className="cursor-pointer text-lg font-bold text-forest">
            {messages.dashboard.guideTitle}
          </summary>
          <div className="mt-5 space-y-5 text-sm text-forest/85">
            {messages.dashboard.guide.map((item) => (
              <section key={item.title}>
                <h2 className="font-bold text-forest">{item.title}</h2>
                <p className="mt-1">{item.body}</p>
              </section>
            ))}
          </div>
        </details>

        {canViewModule('participants') && (
          <AdminDataModule
            {...dataModuleLabels}
            title={messages.dashboard.modules.participants}
            columns={[
              { key: 'name', label: messages.columns.name },
              { key: 'department', label: messages.columns.department },
              { key: 'location', label: messages.columns.location },
              { key: 'status', label: messages.columns.status },
            ]}
            rows={participantModuleRows}
          />
        )}

        {canViewModule('registrations') && (
          <AdminDataModule
            {...dataModuleLabels}
            title={messages.dashboard.modules.registrations}
            columns={[
              { key: 'reference', label: messages.columns.reference },
              { key: 'name', label: messages.columns.name },
              { key: 'department', label: messages.columns.department },
              { key: 'location', label: messages.columns.location },
              { key: 'status', label: messages.columns.status },
              { key: 'created', label: messages.columns.created },
            ]}
            rows={registrationModuleRows}
          />
        )}

        {canViewModule('activities') && (
          <AdminDataModule
            {...dataModuleLabels}
            title={messages.dashboard.modules.activities}
            columns={[
              { key: 'title', label: messages.columns.activity },
              { key: 'category', label: messages.columns.category },
              { key: 'status', label: messages.columns.status },
              { key: 'published', label: messages.columns.published },
            ]}
            rows={activityModuleRows}
          />
        )}

        {canViewModule('events') && (
          <AdminDataModule
            {...dataModuleLabels}
            title={messages.dashboard.modules.events}
            columns={[
              { key: 'title', label: messages.columns.event },
              { key: 'date', label: messages.columns.date },
              { key: 'status', label: messages.columns.status },
              { key: 'published', label: messages.columns.published },
            ]}
            rows={eventModuleRows}
          />
        )}

        {canViewModule('announcements') && (
          <AdminDataModule
            {...dataModuleLabels}
            title={messages.dashboard.modules.announcements}
            columns={[
              { key: 'title', label: messages.columns.announcement },
              { key: 'pinned', label: messages.columns.pinned },
              { key: 'published', label: messages.columns.published },
              { key: 'created', label: messages.columns.created },
            ]}
            rows={announcementModuleRows}
          />
        )}

        {canViewModule('volunteers') && (
          <AdminDataModule
            {...dataModuleLabels}
            title={messages.dashboard.modules.volunteers}
            columns={[
              { key: 'registration', label: messages.columns.registration },
              { key: 'role', label: messages.columns.assignedRole },
              { key: 'floor', label: messages.columns.floorResponsibility },
              { key: 'active', label: messages.columns.active },
            ]}
            rows={volunteerModuleRows}
          />
        )}

        {canViewModule('feedback') && (
          <AdminDataModule
            {...dataModuleLabels}
            title={messages.dashboard.modules.feedback}
            columns={[
              { key: 'category', label: messages.columns.category },
              { key: 'sender', label: messages.columns.sender },
              { key: 'message', label: messages.columns.message },
              { key: 'status', label: messages.columns.status },
              { key: 'created', label: messages.columns.received },
            ]}
            rows={feedbackModuleRows}
          />
        )}

        {canViewModule('reports') && (
          <AdminDataModule
            {...dataModuleLabels}
            title={messages.dashboard.modules.reports}
            columns={[
              { key: 'metric', label: messages.columns.metric },
              { key: 'value', label: messages.columns.count },
            ]}
            rows={reportModuleRows}
          />
        )}

        {canViewModule('settings') && (
          <AdminDataModule
            {...dataModuleLabels}
            title={messages.dashboard.modules.settings}
            columns={[
              { key: 'key', label: messages.columns.setting },
              { key: 'value', label: messages.columns.value },
              { key: 'updated', label: messages.columns.lastUpdated },
            ]}
            rows={settingsModuleRows}
          />
        )}

        {canManagePrayer && (
          <TimetableManager
            locations={orderedHalls}
            timetables={timetableRows ?? []}
            initialLocationCode={selectedLocationCode}
            locale={locale}
            labels={messages.timetable}
          />
        )}

        {canManageWakeup && (
          <section className="rounded-2xl bg-white border border-parchment-border p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">{messages.wakeup.title}</h2>
                <p className="text-xs text-forest/70">{messages.wakeup.privacy}</p>
              </div>
              <form action={runAutoBuddyMatch}>
                <input type="hidden" name="hallId" value={selectedHallId} />
                <button
                  type="submit"
                  disabled={!selectedHallId || !selectedLocationIsActive}
                  className="rounded-xl bg-forest px-5 py-2.5 text-xs font-bold text-gold disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {messages.wakeup.runAutoMatch}
                </button>
              </form>
            </div>

            <form method="get" className="rounded-xl bg-parchment p-4">
              <h3 className="mb-3 text-sm font-bold">{messages.wakeup.filterTitle}</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <label className="text-xs font-semibold">
                  {messages.wakeup.filterLocation}
                  <select
                    name="location"
                    defaultValue={selectedLocationCode}
                    className="mt-1 w-full rounded-lg border border-parchment-border bg-white px-3 py-2"
                  >
                    {orderedHalls.map((hall) => (
                      <option key={hall.id} value={hall.code}>
                        {getDiuLocationLabel(hall.code, locale)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold">
                  {messages.wakeup.filterPreference}
                  <select
                    name="preference"
                    defaultValue={requestedPreference ?? ''}
                    className="mt-1 w-full rounded-lg border border-parchment-border bg-white px-3 py-2"
                  >
                    <option value="">{messages.wakeup.allPreferences}</option>
                    <option value="caller">{messages.wakeup.callers}</option>
                    <option value="receiver">{messages.wakeup.seekers}</option>
                    <option value="both">{messages.wakeup.both}</option>
                  </select>
                </label>
                <label className="text-xs font-semibold">
                  {messages.wakeup.searchName}
                  <input
                    name="q"
                    defaultValue={requestedSearch ?? ''}
                    className="mt-1 w-full rounded-lg border border-parchment-border bg-white px-3 py-2"
                  />
                </label>
                <div className="flex items-end gap-2">
                  <button type="submit" className="rounded-lg bg-forest px-4 py-2 text-xs font-bold text-gold">
                    {messages.wakeup.search}
                  </button>
                  <Link href="/admin/dashboard" className="rounded-lg border border-forest px-4 py-2 text-xs font-semibold">
                    {messages.wakeup.clearFilters}
                  </Link>
                </div>
              </div>
            </form>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {wakeupStats.map((stat) => (
                <div key={stat.label} className="rounded-xl border border-parchment-border bg-parchment p-3">
                  <p className="text-xs text-forest/70">{stat.label}</p>
                  <p className="mt-1 text-xl font-bold">{stat.value}</p>
                </div>
              ))}
            </div>

            {!selectedLocationIsActive && (
              <p className="rounded-xl border border-gold/50 bg-gold/10 p-3 text-xs">
                {messages.wakeup.plannedLocation}
              </p>
            )}

            <div className="overflow-x-auto rounded-xl border border-parchment-border">
              <table className="w-full min-w-[1120px] text-start text-xs">
                <thead className="bg-parchment">
                  <tr>
                    <th className="p-3">{messages.wakeup.name}</th>
                    <th className="p-3">{messages.wakeup.location}</th>
                    <th className="p-3">{messages.wakeup.hallBlock}</th>
                    <th className="p-3">{messages.wakeup.room}</th>
                    <th className="p-3">{messages.wakeup.preference}</th>
                    <th className="p-3">{messages.wakeup.preferredTime}</th>
                    <th className="p-3">{messages.wakeup.contactMethod}</th>
                    <th className="p-3">{messages.wakeup.canWakeInPerson}</th>
                    <th className="p-3">{messages.wakeup.availability}</th>
                    <th className="p-3">{messages.wakeup.assigned}</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-parchment-border">
                  {filteredParticipants.map((participant) => (
                    <tr key={participant.id}>
                      <td className="p-3 font-semibold">{participant.full_name}</td>
                      <td className="p-3">
                        {getDiuLocationLabel(hallById.get(participant.hall_id)?.code ?? '—', locale)}
                      </td>
                      <td className="p-3">{participant.hall_block ?? '—'}</td>
                      <td className="p-3">{participant.room_number ?? '—'}</td>
                      <td className="p-3">{messages.wakeup[participant.participation_preference === 'receiver' ? 'seekers' : participant.participation_preference === 'caller' ? 'callers' : 'both']}</td>
                      <td className="p-3" dir="ltr">{participant.preferred_wakeup_time ?? '—'}</td>
                      <td className="p-3">
                        {participant.preferred_contact_method === 'phone_call'
                          ? messages.wakeup.phoneCall
                          : participant.preferred_contact_method === 'whatsapp'
                            ? messages.wakeup.whatsapp
                            : participant.preferred_contact_method === 'in_person_room'
                              ? messages.wakeup.inPersonRoom
                            : '—'}
                      </td>
                      <td className="p-3">
                        {participant.can_wake_in_person &&
                        ['caller', 'both'].includes(participant.participation_preference)
                          ? (
                              <span className="inline-flex rounded-full bg-forest/10 px-2 py-1 font-semibold text-forest">
                                {messages.wakeup.canWakeInPerson}
                              </span>
                            )
                          : '—'}
                      </td>
                      <td className="p-3">{valueLabels[participant.availability_status] ?? participant.availability_status}</td>
                      <td className="p-3">{assignedCountByCaller.get(participant.id) ?? 0} / {participant.max_assignees}</td>
                      <td className="p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <details className="relative">
                            <summary className="cursor-pointer list-none rounded-lg border border-forest px-2.5 py-1.5 font-semibold hover:bg-parchment">
                              Edit
                            </summary>
                            <form
                              action={updateParticipantAdmin}
                              className="mt-2 w-72 space-y-2 rounded-xl border border-parchment-border bg-white p-3 shadow-lg"
                            >
                              <input type="hidden" name="registrationId" value={participant.id} />
                              <div>
                                <label className="block font-semibold">Name</label>
                                <input
                                  type="text"
                                  name="fullName"
                                  defaultValue={participant.full_name}
                                  required
                                  className="mt-0.5 w-full rounded border border-parchment-border px-2 py-1"
                                />
                              </div>
                              <div className="grid grid-cols-3 gap-1.5">
                                <div>
                                  <label className="block font-semibold">Block</label>
                                  <select
                                    name="hallBlock"
                                    defaultValue={participant.hall_block ?? ''}
                                    className="mt-0.5 w-full rounded border border-parchment-border px-1.5 py-1"
                                  >
                                    <option value="">—</option>
                                    <option value="A">A</option>
                                    <option value="B">B</option>
                                    <option value="C">C</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="block font-semibold">Floor</label>
                                  <input
                                    type="number"
                                    name="floorNumber"
                                    min={1}
                                    max={25}
                                    defaultValue={participant.floor_number ?? ''}
                                    className="mt-0.5 w-full rounded border border-parchment-border px-2 py-1"
                                  />
                                </div>
                                <div>
                                  <label className="block font-semibold">Room</label>
                                  <input
                                    type="text"
                                    name="roomNumber"
                                    defaultValue={participant.room_number ?? ''}
                                    className="mt-0.5 w-full rounded border border-parchment-border px-2 py-1"
                                  />
                                </div>
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                <div>
                                  <label className="block font-semibold">Role</label>
                                  <select
                                    name="preference"
                                    defaultValue={participant.participation_preference}
                                    className="mt-0.5 w-full rounded border border-parchment-border px-1.5 py-1"
                                  >
                                    <option value="caller">Caller</option>
                                    <option value="receiver">Receiver</option>
                                    <option value="both">Both</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="block font-semibold">Wake Time</label>
                                  <input
                                    type="time"
                                    name="preferredWakeupTime"
                                    defaultValue={participant.preferred_wakeup_time?.slice(0, 5) ?? ''}
                                    className="mt-0.5 w-full rounded border border-parchment-border px-2 py-1"
                                  />
                                </div>
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                <div>
                                  <label className="block font-semibold">Contact</label>
                                  <select
                                    name="contactMethod"
                                    defaultValue={participant.preferred_contact_method ?? 'phone_call'}
                                    className="mt-0.5 w-full rounded border border-parchment-border px-1.5 py-1"
                                  >
                                    <option value="phone_call">Phone Call</option>
                                    <option value="whatsapp">WhatsApp</option>
                                    <option value="in_person_room">In-Person Room</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="block font-semibold">Status</label>
                                  <select
                                    name="availabilityStatus"
                                    defaultValue={participant.availability_status}
                                    className="mt-0.5 w-full rounded border border-parchment-border px-1.5 py-1"
                                  >
                                    <option value="active">Active</option>
                                    <option value="paused">Paused</option>
                                    <option value="withdrawn">Withdrawn</option>
                                  </select>
                                </div>
                              </div>
                              <div>
                                <label className="block font-semibold">Max Seekers (1–3)</label>
                                <input
                                  type="number"
                                  name="maxAssignees"
                                  min={1}
                                  max={3}
                                  defaultValue={participant.max_assignees}
                                  className="mt-0.5 w-full rounded border border-parchment-border px-2 py-1"
                                />
                              </div>
                              <button
                                type="submit"
                                className="w-full rounded-lg bg-forest py-1.5 font-bold text-gold"
                              >
                                Save Changes
                              </button>
                            </form>
                          </details>

                          <form action={deleteParticipantAdmin}>
                            <input type="hidden" name="registrationId" value={participant.id} />
                            <ConfirmDeleteButton
                              label="Delete"
                              confirmMessage={`Delete participant "${participant.full_name}" and all their matches?`}
                            />
                          </form>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!filteredParticipants.length && (
                    <tr>
                      <td colSpan={11} className="p-4 text-center text-forest/70">
                        {messages.wakeup.noMatchingParticipants}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="border-t border-parchment-border pt-5 space-y-4">
              <div>
                <h3 className="font-bold">{messages.wakeup.manualAssignment}</h3>
                <form action={createBuddyMatch} className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end text-sm">
                  <div>
                    <label className="block text-xs font-semibold mb-1">{messages.wakeup.caller}</label>
                    <select name="callerRegistrationId" required className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2">
                      <option value="">{messages.wakeup.selectCaller}</option>
                      {filteredCallers.map((caller) => (
                        <option key={caller.id} value={caller.id}>
                          {caller.full_name} — {getDiuLocationLabel(hallById.get(caller.hall_id)?.code ?? '—', locale)} ({messages.wakeup.assignedCount} {assignedCountByCaller.get(caller.id) ?? 0}/{caller.max_assignees})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">{messages.wakeup.seeker}</label>
                    <select name="receiverRegistrationId" required className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2">
                      <option value="">{messages.wakeup.selectSeeker}</option>
                      {filteredReceivers.map((seeker) => (
                        <option key={seeker.id} value={seeker.id}>
                          {seeker.full_name} — {getDiuLocationLabel(hallById.get(seeker.hall_id)?.code ?? '—', locale)} · {seeker.preferred_wakeup_time ?? '—'}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={!selectedLocationIsActive}
                    className="rounded-xl bg-forest px-5 py-2.5 text-xs font-bold text-gold disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {messages.wakeup.assignMatch}
                  </button>
                </form>
              </div>

              <div>
                <h3 className="font-bold">{messages.wakeup.currentMatches}</h3>
                {!selectedMatches.length ? (
                  <p className="mt-2 text-xs text-forest/70">{messages.wakeup.noMatches}</p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {selectedMatches.map((match) => {
                      const caller = participantById.get(match.caller_registration_id);
                      const receiver = participantById.get(match.receiver_registration_id);
                      const pending = ['waiting', 'suggested', 'awaiting_consent'].includes(match.status);
                      return (
                        <article key={match.id} className="rounded-xl bg-parchment p-4 text-xs">
                          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                            <div className="space-y-1">
                              <p className="font-semibold">
                                {caller?.full_name ?? messages.common.unknownCaller}
                                {' → '}
                                {receiver?.full_name ?? messages.common.unknownSeeker}
                              </p>
                              <p className="text-forest/70">
                                {getDiuLocationLabel(hallById.get(match.hall_id)?.code ?? '—', locale)}
                                {' · '}
                                {valueLabels[match.status] ?? match.status}
                                {' · '}
                                {match.scheduled_time ?? receiver?.preferred_wakeup_time ?? '—'}
                              </p>
                              <p className="text-forest/70">
                                {messages.wakeup.callerConsent}: {match.caller_consented ? messages.wakeup.yes : messages.wakeup.no}
                                {' · '}
                                {messages.wakeup.receiverConsent}: {match.receiver_consented ? messages.wakeup.yes : messages.wakeup.no}
                              </p>
                              {pending && <p className="text-forest/70">{messages.wakeup.suggestionStatus}</p>}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {pending && (
                                <>
                                  {match.caller_consented && match.receiver_consented && (
                                    <form action={updateBuddyMatchStatus}>
                                      <input type="hidden" name="matchId" value={match.id} />
                                      <input type="hidden" name="status" value="active" />
                                      <button type="submit" className="rounded-lg bg-forest px-3 py-2 font-semibold text-gold">
                                        {messages.wakeup.approve}
                                      </button>
                                    </form>
                                  )}
                                  <form action={rejectSuggestedBuddyMatch}>
                                    <input type="hidden" name="matchId" value={match.id} />
                                    <button type="submit" className="rounded-lg border border-red-300 px-3 py-2 font-semibold text-red-800">
                                      {messages.wakeup.reject}
                                    </button>
                                  </form>
                                </>
                              )}
                              {!['completed', 'cancelled'].includes(match.status) && (
                                <>
                                  <form action={updateBuddyMatchStatus}>
                                    <input type="hidden" name="matchId" value={match.id} />
                                    <input type="hidden" name="status" value={match.status === 'paused' ? 'active' : 'paused'} />
                                    <button type="submit" className="rounded-lg border border-forest px-3 py-2 font-semibold">
                                      {match.status === 'paused' ? messages.wakeup.active : messages.wakeup.paused}
                                    </button>
                                  </form>
                                  <form action={updateBuddyMatchStatus}>
                                    <input type="hidden" name="matchId" value={match.id} />
                                    <input type="hidden" name="status" value="cancelled" />
                                    <button type="submit" className="rounded-lg border border-red-300 px-3 py-2 font-semibold text-red-800">
                                      {messages.wakeup.cancelled}
                                    </button>
                                  </form>
                                </>
                              )}
                              {['active', 'paused'].includes(match.status) && (
                                <form action={updateBuddyMatchStatus}>
                                  <input type="hidden" name="matchId" value={match.id} />
                                  <input type="hidden" name="status" value="completed" />
                                  <button type="submit" className="rounded-lg border border-forest px-3 py-2 font-semibold">
                                    {valueLabels.completed}
                                  </button>
                                </form>
                              )}

                              <details className="w-full sm:w-auto">
                                <summary className="cursor-pointer list-none rounded-lg border border-forest px-3 py-2 font-semibold hover:bg-white">
                                  Edit Match
                                </summary>
                                <form
                                  action={updateBuddyMatchAdmin}
                                  className="mt-2 grid grid-cols-1 gap-2 rounded-xl border border-parchment-border bg-white p-3 sm:grid-cols-2"
                                >
                                  <input type="hidden" name="matchId" value={match.id} />
                                  <div>
                                    <label className="block font-semibold">Caller</label>
                                    <select
                                      name="callerRegistrationId"
                                      defaultValue={match.caller_registration_id}
                                      className="mt-0.5 w-full rounded border border-parchment-border px-2 py-1"
                                    >
                                      {participants
                                        .filter(
                                          (p) =>
                                            p.hall_id === match.hall_id &&
                                            ['caller', 'both'].includes(p.participation_preference)
                                        )
                                        .map((p) => (
                                          <option key={p.id} value={p.id}>
                                            {p.full_name}
                                          </option>
                                        ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block font-semibold">Receiver</label>
                                    <select
                                      name="receiverRegistrationId"
                                      defaultValue={match.receiver_registration_id}
                                      className="mt-0.5 w-full rounded border border-parchment-border px-2 py-1"
                                    >
                                      {participants
                                        .filter(
                                          (p) =>
                                            p.hall_id === match.hall_id &&
                                            ['receiver', 'both'].includes(p.participation_preference)
                                        )
                                        .map((p) => (
                                          <option key={p.id} value={p.id}>
                                            {p.full_name}
                                          </option>
                                        ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block font-semibold">Wake Time</label>
                                    <input
                                      type="time"
                                      name="scheduledTime"
                                      defaultValue={match.scheduled_time?.slice(0, 5) ?? ''}
                                      className="mt-0.5 w-full rounded border border-parchment-border px-2 py-1"
                                    />
                                  </div>
                                  <div>
                                    <label className="block font-semibold">Status</label>
                                    <select
                                      name="status"
                                      defaultValue={match.status}
                                      className="mt-0.5 w-full rounded border border-parchment-border px-2 py-1"
                                    >
                                      <option value="suggested">Suggested</option>
                                      <option value="awaiting_consent">Awaiting Consent</option>
                                      <option value="active">Active</option>
                                      <option value="paused">Paused</option>
                                      <option value="completed">Completed</option>
                                      <option value="cancelled">Cancelled</option>
                                    </select>
                                  </div>
                                  <button
                                    type="submit"
                                    className="sm:col-span-2 rounded-lg bg-forest py-1.5 font-bold text-gold"
                                  >
                                    Save Match
                                  </button>
                                </form>
                              </details>

                              <form action={deleteBuddyMatchAdmin}>
                                <input type="hidden" name="matchId" value={match.id} />
                                <ConfirmDeleteButton
                                  label="Delete"
                                  confirmMessage="Delete this buddy match permanently?"
                                  className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 font-semibold text-red-800 hover:bg-red-100"
                                />
                              </form>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <h3 className="font-bold">{messages.wakeup.requestTitle}</h3>
                {!changeRequests.length ? (
                  <p className="mt-2 text-xs text-forest/70">{messages.wakeup.noRequests}</p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {changeRequests.map((request) => (
                      <article key={request.id} className="flex flex-col gap-3 rounded-xl bg-parchment p-3 text-xs sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <p className="font-semibold">
                            {participantById.get(request.registration_id)?.full_name ?? messages.common.noRecords}
                          </p>
                          {request.priority === 'high' && (
                            <span className="mt-1 inline-flex rounded-full bg-gold/25 px-2 py-1 font-bold text-forest">
                              {messages.wakeup.highPriority}
                            </span>
                          )}
                          <p className="mt-1 whitespace-pre-wrap break-words text-forest/75">
                            {request.reason === 'Requires in-person room knock buddy'
                              ? messages.wakeup.inPersonBuddyRequestReason
                              : request.reason}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-2">
                          {(['resolved', 'rejected'] as const).map((resolution) => (
                            <form key={resolution} action={resolveBuddyChangeRequest}>
                              <input type="hidden" name="requestId" value={request.id} />
                              <input type="hidden" name="resolution" value={resolution} />
                              <button type="submit" className="rounded-lg border border-forest px-3 py-2 font-semibold">
                                {resolution === 'resolved' ? messages.wakeup.resolve : messages.wakeup.rejectRequest}
                              </button>
                            </form>
                          ))}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {MODULE_PERMISSIONS.room_consent.includes(admin.role) &&
          selectedHallId &&
          selectedLocationIsResidential && (
          <section className="rounded-2xl bg-white border border-parchment-border p-6 space-y-4">
            <h2 className="text-lg font-bold">{messages.consent.title}</h2>
            <form action={upsertRoomConsent} className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-sm items-end">
              <input type="hidden" name="hallId" value={selectedHallId} />
              <div>
                <label className="block text-xs font-semibold mb-1">{messages.consent.roomNumber}</label>
                <input type="text" name="roomNumber" required className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{messages.consent.floor}</label>
                <input type="number" name="floorNumber" min={1} max={25} required className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{messages.consent.totalOccupants}</label>
                <input type="number" name="totalOccupants" min={1} max={12} required className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{messages.consent.consented}</label>
                <input type="number" name="consentedOccupants" min={0} max={12} required className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{messages.consent.objections}</label>
                <input type="number" name="objectionCount" min={0} max={12} required className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
              </div>
              <button type="submit" className="sm:col-span-5 justify-self-start rounded-xl bg-forest px-5 py-2.5 text-xs font-bold text-gold">
                {messages.consent.save}
              </button>
            </form>

            {selectedRoomConsents.length === 0 ? (
              <p className="text-xs text-forest/70">{messages.consent.empty}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="bg-parchment">
                    <tr>
                      <th className="p-2.5">{messages.consent.room}</th>
                      <th className="p-2.5">{messages.consent.consentedTotal}</th>
                      <th className="p-2.5">{messages.consent.objections}</th>
                      <th className="p-2.5">{messages.consent.knockingAllowed}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-parchment-border">
                    {selectedRoomConsents.map((rc) => (
                      <tr key={rc.id}>
                        <td className="p-2.5 font-bold">{messages.consent.room} {rc.room_number}</td>
                        <td className="p-2.5">{rc.consented_occupants} / {rc.total_occupants}</td>
                        <td className="p-2.5">{rc.objection_count}</td>
                        <td className="p-2.5 font-bold">
                          {rc.knocking_allowed ? messages.consent.allConsented : messages.consent.callsOnly}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}