import Link from 'next/link';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { requireAdminRole, MODULE_PERMISSIONS } from '@/lib/permissions/rbac';
import {
  createBuddyMatch,
  createHall,
  removeBuddyMatch,
  runAutoBuddyMatch,
  signOutAdmin,
  updateBuddyMatchStatus,
  updatePrayerTimetable,
  upsertRoomConsent,
} from '@/app/actions/admin-actions';
import '@/app/globals.css';

type WakeupParticipant = {
  id: string;
  full_name: string;
  hall_id: string;
  floor_number: number | null;
  phone_number: string;
  wakeup_preference: 'caller' | 'seeker' | 'both' | 'none';
};

type BuddyMatch = {
  id: string;
  caller_registration_id: string;
  seeker_registration_id: string;
  status: string;
};

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ hallId?: string }>;
}) {
  const admin = await requireAdminRole([
    'super_admin',
    'coordinator',
    'wakeup_coordinator',
    'content_manager',
  ]);
  const { hallId: requestedHallId } = await searchParams;
  const supabase = await createSupabaseServerClient();
  const canManageWakeup = MODULE_PERMISSIONS.wakeup.includes(admin.role);

  const [
    { count: totalRegistrations },
    { count: activeParticipants },
    { count: activeWakeupRequests },
    { count: activeMatches },
    { data: halls },
    { data: roomConsents },
    { data: wakeupParticipants },
    { data: matches },
  ] = await Promise.all([
    supabase.from('registrations').select('*', { count: 'exact', head: true }),
    supabase.from('registrations').select('*', { count: 'exact', head: true }).eq('status', 'active'),
    supabase.from('wakeup_requests').select('*', { count: 'exact', head: true }).eq('status', 'active'),
    supabase.from('buddy_matches').select('*', { count: 'exact', head: true }).eq('status', 'active'),
    supabase.from('halls').select('id, code, name_en, name_bn, name_ar').eq('is_active', true).order('code'),
    MODULE_PERMISSIONS.room_consent.includes(admin.role)
      ? supabase.from('room_consents').select('*').order('room_number', { ascending: true })
      : Promise.resolve({ data: null }),
    canManageWakeup
      ? supabase
          .from('registrations')
          .select('id, full_name, hall_id, floor_number, phone_number, wakeup_preference, wakeup_requests!inner(registration_id)')
          .eq('wakeup_consent', true)
          .neq('wakeup_preference', 'none')
          .in('status', ['pending', 'active'])
          .eq('wakeup_requests.status', 'active')
          .eq('wakeup_requests.consent_granted', true)
      : Promise.resolve({ data: null }),
    canManageWakeup
      ? supabase
          .from('buddy_matches')
          .select('id, caller_registration_id, seeker_registration_id, status')
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: null }),
  ]);

  const defaultHallId = halls?.[0]?.id ?? '';
  const selectedHallId = halls?.some((hall) => hall.id === requestedHallId)
    ? requestedHallId!
    : defaultHallId;
  const { data: timetable } = selectedHallId
    ? await supabase.from('prayer_times').select('*').eq('hall_id', selectedHallId).maybeSingle()
    : { data: null };
  const hallById = new Map((halls ?? []).map((hall) => [hall.id, hall]));
  const participants = (wakeupParticipants ?? []) as WakeupParticipant[];
  const buddyMatches = (matches ?? []) as BuddyMatch[];
  const participantById = new Map(participants.map((participant) => [participant.id, participant]));
  const callers = participants.filter(
    (participant) => participant.wakeup_preference === 'caller' || participant.wakeup_preference === 'both'
  );
  const seekers = participants.filter(
    (participant) => participant.wakeup_preference === 'seeker' || participant.wakeup_preference === 'both'
  );
  const assignedCountByCaller = new Map<string, number>();
  for (const match of buddyMatches) {
    if (['pending', 'awaiting_consent', 'active'].includes(match.status)) {
      assignedCountByCaller.set(
        match.caller_registration_id,
        (assignedCountByCaller.get(match.caller_registration_id) ?? 0) + 1
      );
    }
  }

  return (
    <div className="min-h-screen bg-parchment text-forest">
      <header className="bg-forest text-parchment border-b border-gold/30 px-6 py-4 flex items-center justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-gold">{admin.role}</p>
          <h1 className="text-lg font-bold">RIJALUL FAJR — Coordinator Dashboard</h1>
        </div>
        <div className="flex items-center gap-4">
          <Link href="/en" className="text-xs font-semibold text-gold hover:underline">
            Public Website
          </Link>
          <form action={signOutAdmin}>
            <button type="submit" className="rounded-lg border border-gold/40 px-3 py-1.5 text-xs font-bold text-gold hover:bg-forest-light">
              Sign Out
            </button>
          </form>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-8 space-y-8">
        <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-white border border-parchment-border p-5">
            <p className="text-xs text-forest/70">Total Registrations</p>
            <p className="text-2xl font-bold mt-1">{totalRegistrations ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-white border border-parchment-border p-5">
            <p className="text-xs text-forest/70">Active Participants</p>
            <p className="text-2xl font-bold mt-1">{activeParticipants ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-white border border-parchment-border p-5">
            <p className="text-xs text-forest/70">Active Wake-Up Requests</p>
            <p className="text-2xl font-bold mt-1">{activeWakeupRequests ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-white border border-parchment-border p-5">
            <p className="text-xs text-forest/70">Active Buddy Matches</p>
            <p className="text-2xl font-bold mt-1">{activeMatches ?? 0}</p>
          </div>
        </section>

        <details className="rounded-2xl bg-white border border-parchment-border p-6">
          <summary className="cursor-pointer text-lg font-bold text-forest">
            How to Use the Coordinator Portal (Step-by-Step Guide)
          </summary>
          <div className="mt-5 space-y-5 text-sm text-forest/85">
            <section>
              <h2 className="font-bold text-forest">1. Managing Prayer Timetables (Multi-Location)</h2>
              <p className="mt-1">
                Select an active location such as YKSG-1, YKSG-2, YKSG-3, or Central Mosque from the Location dropdown and click <strong>View</strong> to load its schedule. Update prayer and Jamaat times, set the verification status to <strong>Verified</strong> when confirmed, then click <strong>Save Prayer Timetable</strong>. Coordinators can update any location&apos;s schedule.
              </p>
            </section>
            <section>
              <h2 className="font-bold text-forest">2. Adding New Locations</h2>
              <p className="mt-1">
                Use <strong>Add New Location / Hall</strong> to add a future hall or mosque with its code and English, Bangla, and Arabic names; no direct database editing is needed.
              </p>
            </section>
            <section>
              <h2 className="font-bold text-forest">3. Wake-Up Call &amp; Buddy Matching (Auto &amp; Manual)</h2>
              <p className="mt-1">
                Participants choose Caller (willing to call up to 3 seekers), Seeker (wants a pre-Fajr call), Both, or Not Interested. Not Interested participants remain eligible for general activities and are excluded from wake-up calls.
              </p>
              <p className="mt-1">
                Click <strong>Run Auto-Match</strong> to pair unmatched seekers with available callers in the same hall, prioritizing the same floor. Use <strong>Manual Assignment</strong> to choose specific callers and seekers, then change or remove matches as needed.
              </p>
            </section>
            <section>
              <h2 className="font-bold text-forest">4. Room Consent &amp; Privacy Rules</h2>
              <p className="mt-1">
                Never knock on a room door unless <strong>100% of occupants have explicitly consented and there are 0 objections</strong> in Private Room Consent Records. Otherwise, reminders must be by phone call or message. Never share participant phone numbers publicly.
              </p>
            </section>
          </div>
        </details>

        {MODULE_PERMISSIONS.prayer_times.includes(admin.role) && (
          <section className="rounded-2xl bg-white border border-parchment-border p-6 space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h2 className="text-lg font-bold">Manage Prayer Timetable (Asia/Dhaka)</h2>
              {halls?.length ? (
                <form method="get" className="flex items-end gap-2 text-sm">
                  <div>
                    <label htmlFor="prayerHallId" className="block text-xs font-semibold mb-1">Location</label>
                    <select
                      id="prayerHallId"
                      name="hallId"
                      defaultValue={selectedHallId}
                      className="rounded-xl border border-parchment-border bg-parchment px-3 py-2"
                    >
                      {halls.map((hall) => (
                        <option key={hall.id} value={hall.id}>{hall.code} — {hall.name_en}</option>
                      ))}
                    </select>
                  </div>
                  <button type="submit" className="rounded-xl border border-forest px-4 py-2 text-xs font-bold">
                    View
                  </button>
                </form>
              ) : null}
            </div>

            {!selectedHallId ? (
              <p className="text-sm text-forest/70">Add an active location before managing its timetable.</p>
            ) : (
              <form action={updatePrayerTimetable} className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                <input type="hidden" name="hallId" value={selectedHallId} />
                <div>
                  <label className="block text-xs font-semibold mb-1">Fajr Start Time</label>
                  <input type="time" name="fajrStartTime" defaultValue={timetable?.fajr_start_time ?? ''} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Fajr Jamaat Time</label>
                  <input type="time" name="fajrJamaatTime" defaultValue={timetable?.fajr_jamaat_time ?? ''} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Zuhr Time</label>
                  <input type="time" name="zuhrTime" defaultValue={timetable?.zuhr_time ?? ''} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Asr Time</label>
                  <input type="time" name="asrTime" defaultValue={timetable?.asr_time ?? ''} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Maghrib Note (EN)</label>
                  <input type="text" name="maghribNoteEn" defaultValue={timetable?.maghrib_note_en ?? ''} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Maghrib Note (BN)</label>
                  <input type="text" name="maghribNoteBn" defaultValue={timetable?.maghrib_note_bn ?? ''} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Maghrib Note (AR)</label>
                  <input type="text" name="maghribNoteAr" defaultValue={timetable?.maghrib_note_ar ?? ''} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Isha Time</label>
                  <input type="time" name="ishaTime" defaultValue={timetable?.isha_time ?? ''} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Verification Status</label>
                  <select name="verificationStatus" defaultValue={timetable?.verification_status ?? 'unverified'} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2">
                    <option value="unverified">Unverified</option>
                    <option value="verified">Verified</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <button type="submit" className="rounded-xl bg-forest px-5 py-2.5 text-xs font-bold text-gold">
                    Save Prayer Timetable
                  </button>
                </div>
              </form>
            )}

            <div className="border-t border-parchment-border pt-5">
              <h3 className="font-bold">Add New Location / Hall</h3>
              <form action={createHall} className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                <div>
                  <label className="block text-xs font-semibold mb-1">Code</label>
                  <input name="code" required placeholder="CENTRAL-MOSQUE" className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Name (EN)</label>
                  <input name="nameEn" required className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Name (BN)</label>
                  <input name="nameBn" required className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Name (AR)</label>
                  <input name="nameAr" required dir="rtl" className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
                </div>
                <button type="submit" className="sm:col-span-2 lg:col-span-4 justify-self-start rounded-xl bg-forest px-5 py-2.5 text-xs font-bold text-gold">
                  Add Location
                </button>
              </form>
            </div>
          </section>
        )}

        {canManageWakeup && (
          <section className="rounded-2xl bg-white border border-parchment-border p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">Wake-Up Call &amp; Buddy Matching</h2>
                <p className="text-xs text-forest/70">Private participant details are visible only to authorized coordinators.</p>
              </div>
              <form action={runAutoBuddyMatch}>
                <button type="submit" className="rounded-xl bg-forest px-5 py-2.5 text-xs font-bold text-gold">
                  Run Auto-Match
                </button>
              </form>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {[
                { title: 'Active Wake-Up Callers', rows: callers },
                { title: 'Active Wake-Up Seekers (Receivers)', rows: seekers },
              ].map(({ title, rows }) => (
                <div key={title} className="space-y-2">
                  <h3 className="font-bold">{title}</h3>
                  {!rows.length ? (
                    <p className="rounded-xl bg-parchment p-3 text-xs text-forest/70">No active participants.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-parchment">
                          <tr>
                            <th className="p-2">Name</th>
                            <th className="p-2">Location</th>
                            <th className="p-2">Floor</th>
                            <th className="p-2">Phone</th>
                            {title.includes('Callers') && <th className="p-2">Assigned</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-parchment-border">
                          {rows.map((participant) => (
                            <tr key={participant.id}>
                              <td className="p-2 font-semibold">{participant.full_name}</td>
                              <td className="p-2">{hallById.get(participant.hall_id)?.name_en ?? '—'}</td>
                              <td className="p-2">{participant.floor_number ?? '—'}</td>
                              <td className="p-2" dir="ltr">{participant.phone_number}</td>
                              {title.includes('Callers') && (
                                <td className="p-2">{assignedCountByCaller.get(participant.id) ?? 0} / 3</td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="border-t border-parchment-border pt-5 space-y-4">
              <div>
                <h3 className="font-bold">Manual Assignment</h3>
                <form action={createBuddyMatch} className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end text-sm">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Caller</label>
                    <select name="callerRegistrationId" required className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2">
                      <option value="">Select caller</option>
                      {callers.map((caller) => (
                        <option key={caller.id} value={caller.id}>
                          {caller.full_name} — {hallById.get(caller.hall_id)?.code ?? '—'} (assigned {assignedCountByCaller.get(caller.id) ?? 0}/3)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Seeker</label>
                    <select name="seekerRegistrationId" required className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2">
                      <option value="">Select seeker</option>
                      {seekers.map((seeker) => (
                        <option key={seeker.id} value={seeker.id}>
                          {seeker.full_name} — {hallById.get(seeker.hall_id)?.code ?? '—'} · Floor {seeker.floor_number ?? '—'}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button type="submit" className="rounded-xl bg-forest px-5 py-2.5 text-xs font-bold text-gold">
                    Assign Match
                  </button>
                </form>
              </div>

              <div>
                <h3 className="font-bold">Current Matches</h3>
                {!buddyMatches.length ? (
                  <p className="mt-2 text-xs text-forest/70">No buddy matches recorded yet.</p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {buddyMatches.map((match) => (
                      <div key={match.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-parchment p-3 text-xs">
                        <p>
                          <span className="font-semibold">{participantById.get(match.caller_registration_id)?.full_name ?? 'Unknown caller'}</span>
                          {' → '}
                          <span className="font-semibold">{participantById.get(match.seeker_registration_id)?.full_name ?? 'Unknown seeker'}</span>
                          <span className="ml-2 text-forest/70">{match.status}</span>
                        </p>
                        <div className="flex items-center gap-2">
                          <form action={updateBuddyMatchStatus} className="flex items-center gap-2">
                            <input type="hidden" name="matchId" value={match.id} />
                            <select name="status" required defaultValue="" className="rounded-lg border border-parchment-border bg-white px-2 py-1">
                              <option value="" disabled>Change status ({match.status})</option>
                              <option value="active">Active</option>
                              <option value="paused">Paused</option>
                              <option value="cancelled">Cancelled</option>
                            </select>
                            <button type="submit" className="rounded-lg border border-forest px-3 py-1 font-semibold">Save</button>
                          </form>
                          <form action={removeBuddyMatch}>
                            <input type="hidden" name="matchId" value={match.id} />
                            <button type="submit" className="rounded-lg border border-red-300 px-3 py-1 font-semibold text-red-800">Remove</button>
                          </form>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {MODULE_PERMISSIONS.room_consent.includes(admin.role) && selectedHallId && (
          <section className="rounded-2xl bg-white border border-parchment-border p-6 space-y-4">
            <h2 className="text-lg font-bold">Private Room Consent Records (100% Consent Required to Knock)</h2>
            <form action={upsertRoomConsent} className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-sm items-end">
              <input type="hidden" name="hallId" value={selectedHallId} />
              <div>
                <label className="block text-xs font-semibold mb-1">Room Number</label>
                <input type="text" name="roomNumber" required placeholder="e.g., 402" className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Floor</label>
                <input type="number" name="floorNumber" min={1} max={25} required defaultValue={4} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Total Occupants</label>
                <input type="number" name="totalOccupants" min={1} max={12} required defaultValue={4} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Consented</label>
                <input type="number" name="consentedOccupants" min={0} max={12} required defaultValue={0} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Objections</label>
                <input type="number" name="objectionCount" min={0} max={12} required defaultValue={0} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
              </div>
              <button type="submit" className="sm:col-span-5 justify-self-start rounded-xl bg-forest px-5 py-2.5 text-xs font-bold text-gold">
                Save Room Consent Log
              </button>
            </form>

            {!roomConsents || roomConsents.length === 0 ? (
              <p className="text-xs text-forest/70">No room consent logs recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-parchment">
                    <tr>
                      <th className="p-2.5">Room</th>
                      <th className="p-2.5">Consented / Total</th>
                      <th className="p-2.5">Objections</th>
                      <th className="p-2.5">Knocking Allowed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-parchment-border">
                    {roomConsents.map((rc) => (
                      <tr key={rc.id}>
                        <td className="p-2.5 font-bold">Room {rc.room_number}</td>
                        <td className="p-2.5">{rc.consented_occupants} / {rc.total_occupants}</td>
                        <td className="p-2.5">{rc.objection_count}</td>
                        <td className="p-2.5 font-bold">
                          {rc.knocking_allowed ? 'Yes (100% Consented)' : 'No (Calls/Messages Only)'}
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
