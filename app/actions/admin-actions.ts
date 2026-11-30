'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { requireAdminRole, recordAuditLog } from '@/lib/permissions/rbac';

export async function signOutAdmin() {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut();

  if (error) {
    throw new Error(error.message);
  }

  redirect('/admin/login');
}

export async function upsertPrayerTimetable(formData: FormData) {
  const admin = await requireAdminRole(['super_admin', 'coordinator']);
  const supabase = await createSupabaseServerClient();

  const locationCode = String(formData.get('locationCode') || '').trim();
  if (!locationCode) {
    throw new Error('A location must be selected.');
  }

  const { data: location, error: locationError } = await supabase
    .from('halls')
    .select('id, code, name_en')
    .eq('code', locationCode)
    .eq('is_active', true)
    .maybeSingle();

  if (locationError) {
    throw new Error(locationError.message);
  }
  if (!location) {
    throw new Error('The selected location is unavailable.');
  }

  const fajrStartTime = String(formData.get('fajrStartTime') || '') || null;
  const fajrJamaatTime = String(formData.get('fajrJamaatTime') || '') || null;
  const zuhrTime = String(formData.get('zuhrTime') || '') || null;
  const asrTime = String(formData.get('asrTime') || '') || null;
  const maghribNoteEn = String(formData.get('maghribNoteEn') || '') || null;
  const maghribNoteBn = String(formData.get('maghribNoteBn') || '') || null;
  const maghribNoteAr = String(formData.get('maghribNoteAr') || '') || null;
  const ishaTime = String(formData.get('ishaTime') || '') || null;
  const verificationStatus =
    formData.get('verificationStatus') === 'verified' ? 'verified' : 'unverified';

  const { error } = await supabase.from('prayer_times').upsert(
    {
      hall_id: location.id,
      fajr_start_time: fajrStartTime,
      fajr_jamaat_time: fajrJamaatTime,
      zuhr_time: zuhrTime,
      asr_time: asrTime,
      maghrib_note_en: maghribNoteEn,
      maghrib_note_bn: maghribNoteBn,
      maghrib_note_ar: maghribNoteAr,
      isha_time: ishaTime,
      verification_status: verificationStatus,
      updated_by: admin.userId,
    },
    { onConflict: 'hall_id' }
  );

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath('/[locale]', 'page');
  revalidatePath('/en');
  revalidatePath('/bn');
  revalidatePath('/ar');
  revalidatePath('/admin/dashboard');

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action: 'UPDATE_PRAYER_TIMES',
    targetTable: 'prayer_times',
    metadata: { locationCode, verificationStatus, fajrJamaatTime },
  });
}

export async function createHall(formData: FormData) {
  const admin = await requireAdminRole(['super_admin', 'coordinator']);
  const supabase = await createSupabaseServerClient();

  const code = String(formData.get('code') || '').trim().toUpperCase();
  const nameEn = String(formData.get('nameEn') || '').trim();
  const nameBn = String(formData.get('nameBn') || '').trim();
  const nameAr = String(formData.get('nameAr') || '').trim();

  if (!/^[A-Z0-9][A-Z0-9-]{1,39}$/.test(code) || !nameEn || !nameBn || !nameAr) {
    throw new Error('Provide a valid location code and all three location names.');
  }

  const { data, error } = await supabase
    .from('halls')
    .insert({
      code,
      name_en: nameEn,
      name_bn: nameBn,
      name_ar: nameAr,
      is_active: true,
    })
    .select('id')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action: 'CREATE_HALL',
    targetTable: 'halls',
    targetId: data.id,
    metadata: { code },
  });

  revalidatePath('/admin/dashboard');
  revalidatePath('/en');
  revalidatePath('/bn');
  revalidatePath('/ar');
}

export async function upsertRoomConsent(formData: FormData) {
  const admin = await requireAdminRole(['super_admin', 'wakeup_coordinator']);
  const supabase = await createSupabaseServerClient();

  const hallId = String(formData.get('hallId') || '').trim();
  const roomNumber = String(formData.get('roomNumber') || '').trim();
  const parseInteger = (field: string, minimum: number, maximum: number) => {
    const raw = formData.get(field);
    if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
      throw new Error(`Provide a valid value for ${field}.`);
    }

    const value = Number(raw);
    if (!Number.isInteger(value) || value < minimum || value > maximum) {
      throw new Error(`The value for ${field} is outside the allowed range.`);
    }
    return value;
  };
  const floorNumber = parseInteger('floorNumber', 1, 25);
  const totalOccupants = parseInteger('totalOccupants', 1, 12);
  const consentedOccupants = parseInteger('consentedOccupants', 0, totalOccupants);
  const objectionCount = parseInteger('objectionCount', 0, totalOccupants);

  if (!hallId || !roomNumber || roomNumber.length > 20) {
    throw new Error('Provide an active location and a valid room number.');
  }

  const { data: activeHall, error: hallError } = await supabase
    .from('halls')
    .select('id')
    .eq('id', hallId)
    .eq('is_active', true)
    .maybeSingle();

  if (hallError) {
    throw new Error(hallError.message);
  }
  if (!activeHall) {
    throw new Error('The selected location is unavailable.');
  }

  const { error } = await supabase.from('room_consents').upsert(
    {
      hall_id: hallId,
      room_number: roomNumber,
      floor_number: floorNumber,
      total_occupants: totalOccupants,
      consented_occupants: consentedOccupants,
      objection_count: objectionCount,
      verified_by: admin.userId,
      last_verified_at: new Date().toISOString(),
    },
    { onConflict: 'hall_id,room_number' }
  );

  if (error) {
    throw new Error(error.message);
  }

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action: 'UPSERT_ROOM_CONSENT',
    targetTable: 'room_consents',
    metadata: { roomNumber, consentedOccupants, totalOccupants, objectionCount },
  });

  revalidatePath('/admin/dashboard');
}

export async function createBuddyMatch(formData: FormData) {
  const admin = await requireAdminRole(['super_admin', 'coordinator', 'wakeup_coordinator']);
  const supabase = await createSupabaseServerClient();

  const callerRegistrationId = String(formData.get('callerRegistrationId') || '');
  const seekerRegistrationId = String(formData.get('seekerRegistrationId') || '');
  if (!callerRegistrationId || !seekerRegistrationId || callerRegistrationId === seekerRegistrationId) {
    throw new Error('Select a different eligible caller and seeker.');
  }

  const { data: requests, error: requestError } = await supabase
    .from('wakeup_requests')
    .select('registration_id, role_preference, max_seekers')
    .in('registration_id', [callerRegistrationId, seekerRegistrationId])
    .eq('status', 'active')
    .eq('consent_granted', true);

  if (requestError) {
    throw new Error(requestError.message);
  }

  const { data: registrations, error: registrationError } = await supabase
    .from('registrations')
    .select('id, status, wakeup_consent, wakeup_preference')
    .in('id', [callerRegistrationId, seekerRegistrationId]);

  if (registrationError) {
    throw new Error(registrationError.message);
  }

  const caller = registrations?.find((registration) => registration.id === callerRegistrationId);
  const seeker = registrations?.find((registration) => registration.id === seekerRegistrationId);
  const callerRequest = requests?.find((request) => request.registration_id === callerRegistrationId);
  const seekerRequest = requests?.find((request) => request.registration_id === seekerRegistrationId);
  if (
    !caller?.wakeup_consent ||
    !seeker?.wakeup_consent ||
    !['pending', 'active'].includes(caller.status) ||
    !['pending', 'active'].includes(seeker.status) ||
    !['caller', 'both'].includes(caller.wakeup_preference) ||
    !['seeker', 'both'].includes(seeker.wakeup_preference) ||
    !callerRequest ||
    !seekerRequest ||
    !['caller', 'both'].includes(callerRequest.role_preference) ||
    !['seeker', 'both'].includes(seekerRequest.role_preference)
  ) {
    throw new Error('Both participants must have an active, consented wake-up request.');
  }

  const { count: assignedCount, error: assignedCountError } = await supabase
    .from('buddy_matches')
    .select('id', { count: 'exact', head: true })
    .eq('caller_registration_id', callerRegistrationId)
    .in('status', ['pending', 'awaiting_consent', 'active']);

  if (assignedCountError) {
    throw new Error(assignedCountError.message);
  }
  if ((assignedCount ?? 0) >= Math.min(3, callerRequest.max_seekers)) {
    throw new Error('This caller has reached the maximum number of assigned seekers.');
  }

  const { data, error } = await supabase
    .from('buddy_matches')
    .insert({
      caller_registration_id: callerRegistrationId,
      seeker_registration_id: seekerRegistrationId,
      caller_consent: true,
      seeker_consent: false,
      status: 'awaiting_consent',
      assigned_by: admin.userId,
    })
    .select('id')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action: 'CREATE_BUDDY_MATCH',
    targetTable: 'buddy_matches',
    targetId: data.id,
  });

  revalidatePath('/admin/dashboard');
}

export async function runAutoBuddyMatch() {
  const admin = await requireAdminRole(['super_admin', 'coordinator', 'wakeup_coordinator']);
  const supabase = await createSupabaseServerClient();

  const [
    { data: requests, error: requestError },
    { data: participants, error: participantError },
    { data: matches, error: matchError },
  ] = await Promise.all([
    supabase
      .from('wakeup_requests')
      .select('registration_id, role_preference, max_seekers')
      .eq('status', 'active')
      .eq('consent_granted', true),
    supabase
      .from('registrations')
      .select('id, hall_id, floor_number, wakeup_preference, wakeup_consent')
      .eq('wakeup_consent', true)
      .neq('wakeup_preference', 'none')
      .in('status', ['pending', 'active']),
    supabase
      .from('buddy_matches')
      .select('caller_registration_id, seeker_registration_id, status'),
  ]);

  if (requestError || participantError || matchError) {
    throw new Error(
      requestError?.message ?? participantError?.message ?? matchError?.message ?? 'Unable to load wake-up matching data.'
    );
  }

  const requestsByParticipant = new Map(
    (requests ?? []).map((request) => [request.registration_id, request])
  );
  const eligible = (participants ?? []).filter((participant) =>
    requestsByParticipant.has(participant.id)
  );
  const existingMatches = matches ?? [];
  const unavailableSeekers = new Set(
    existingMatches
      .filter((match) => match.status !== 'cancelled')
      .map((match) => match.seeker_registration_id)
  );
  const existingPairs = new Set(
    existingMatches.map(
      (match) => `${match.caller_registration_id}:${match.seeker_registration_id}`
    )
  );
  const assignedCounts = new Map<string, number>();

  for (const match of existingMatches) {
    if (['pending', 'awaiting_consent', 'active'].includes(match.status)) {
      assignedCounts.set(
        match.caller_registration_id,
        (assignedCounts.get(match.caller_registration_id) ?? 0) + 1
      );
    }
  }

  const callers = eligible.filter((participant) => {
    const request = requestsByParticipant.get(participant.id);
    return (
      request &&
      ['caller', 'both'].includes(request.role_preference) &&
      (participant.wakeup_preference === 'caller' || participant.wakeup_preference === 'both')
    );
  });
  const seekers = eligible
    .filter((participant) => {
      const request = requestsByParticipant.get(participant.id);
      return (
        request &&
        ['seeker', 'both'].includes(request.role_preference) &&
        (participant.wakeup_preference === 'seeker' || participant.wakeup_preference === 'both') &&
        !unavailableSeekers.has(participant.id)
      );
    })
    .sort((a, b) => {
      if (a.hall_id !== b.hall_id) return a.hall_id.localeCompare(b.hall_id);
      return (a.floor_number ?? 0) - (b.floor_number ?? 0);
    });

  const newMatches: {
    caller_registration_id: string;
    seeker_registration_id: string;
    caller_consent: boolean;
    seeker_consent: boolean;
    status: 'active';
    assigned_by: string;
  }[] = [];

  for (const seeker of seekers) {
    const availableCallers = callers
      .filter((caller) => {
        const request = requestsByParticipant.get(caller.id);
        const capacity = Math.min(3, request?.max_seekers ?? 3);
        return (
          caller.id !== seeker.id &&
          caller.hall_id === seeker.hall_id &&
          (assignedCounts.get(caller.id) ?? 0) < capacity &&
          !existingPairs.has(`${caller.id}:${seeker.id}`)
        );
      })
      .sort((a, b) => {
        const aSameFloor = seeker.floor_number !== null && a.floor_number === seeker.floor_number;
        const bSameFloor = seeker.floor_number !== null && b.floor_number === seeker.floor_number;
        if (aSameFloor !== bSameFloor) return aSameFloor ? -1 : 1;
        return (assignedCounts.get(a.id) ?? 0) - (assignedCounts.get(b.id) ?? 0);
      });

    const caller = availableCallers[0];
    if (!caller) continue;

    newMatches.push({
      caller_registration_id: caller.id,
      seeker_registration_id: seeker.id,
      caller_consent: true,
      seeker_consent: true,
      status: 'active',
      assigned_by: admin.userId,
    });
    assignedCounts.set(caller.id, (assignedCounts.get(caller.id) ?? 0) + 1);
    unavailableSeekers.add(seeker.id);
    existingPairs.add(`${caller.id}:${seeker.id}`);
  }

  if (newMatches.length) {
    const { error } = await supabase.from('buddy_matches').insert(newMatches);
    if (error) {
      throw new Error(error.message);
    }
  }

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action: 'AUTO_MATCH_BUDDIES',
    targetTable: 'buddy_matches',
    metadata: { matchCount: newMatches.length },
  });

  revalidatePath('/admin/dashboard');
}

export async function updateBuddyMatchStatus(formData: FormData) {
  const admin = await requireAdminRole(['super_admin', 'coordinator', 'wakeup_coordinator']);
  const supabase = await createSupabaseServerClient();
  const matchId = String(formData.get('matchId') || '');
  const status = String(formData.get('status') || '');

  if (!matchId || !['active', 'paused', 'cancelled'].includes(status)) {
    throw new Error('Select a valid match and status.');
  }

  const { error } = await supabase
    .from('buddy_matches')
    .update({ status })
    .eq('id', matchId);

  if (error) {
    throw new Error(error.message);
  }

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action: 'UPDATE_BUDDY_MATCH_STATUS',
    targetTable: 'buddy_matches',
    targetId: matchId,
    metadata: { status },
  });

  revalidatePath('/admin/dashboard');
}

export async function removeBuddyMatch(formData: FormData) {
  const admin = await requireAdminRole(['super_admin', 'coordinator', 'wakeup_coordinator']);
  const supabase = await createSupabaseServerClient();
  const matchId = String(formData.get('matchId') || '');

  if (!matchId) {
    throw new Error('A match must be selected.');
  }

  const { error } = await supabase.from('buddy_matches').delete().eq('id', matchId);
  if (error) {
    throw new Error(error.message);
  }

  await recordAuditLog({
    actorId: admin.userId,
    actorRole: admin.role,
    action: 'REMOVE_BUDDY_MATCH',
    targetTable: 'buddy_matches',
    targetId: matchId,
  });

  revalidatePath('/admin/dashboard');
}
