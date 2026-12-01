import { redirect } from 'next/navigation';
import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase/server';

export type AdminRole =
  | 'super_admin'
  | 'coordinator'
  | 'diu_wide_coordinator'
  | 'hall_coordinator'
  | 'central_mosque_coordinator'
  | 'wakeup_coordinator'
  | 'content_manager';

export const MODULE_PERMISSIONS: Record<string, AdminRole[]> = {
  overview: ['super_admin', 'diu_wide_coordinator', 'coordinator', 'hall_coordinator', 'central_mosque_coordinator', 'wakeup_coordinator', 'content_manager'],
  participants: ['super_admin', 'diu_wide_coordinator', 'coordinator', 'hall_coordinator', 'central_mosque_coordinator'],
  registrations: ['super_admin', 'diu_wide_coordinator', 'coordinator', 'hall_coordinator', 'central_mosque_coordinator'],
  wakeup: ['super_admin', 'diu_wide_coordinator', 'coordinator', 'hall_coordinator', 'wakeup_coordinator'],
  room_consent: ['super_admin', 'diu_wide_coordinator', 'coordinator', 'hall_coordinator', 'wakeup_coordinator'],
  activities: ['super_admin', 'diu_wide_coordinator', 'coordinator', 'hall_coordinator', 'central_mosque_coordinator', 'content_manager'],
  events: ['super_admin', 'diu_wide_coordinator', 'coordinator', 'hall_coordinator', 'central_mosque_coordinator', 'content_manager'],
  announcements: ['super_admin', 'diu_wide_coordinator', 'coordinator', 'hall_coordinator', 'central_mosque_coordinator', 'content_manager'],
  volunteers: ['super_admin', 'diu_wide_coordinator', 'coordinator', 'hall_coordinator', 'central_mosque_coordinator'],
  feedback: ['super_admin', 'diu_wide_coordinator', 'coordinator', 'hall_coordinator', 'central_mosque_coordinator', 'wakeup_coordinator'],
  prayer_times: ['super_admin', 'diu_wide_coordinator', 'coordinator', 'hall_coordinator', 'central_mosque_coordinator'],
  reports: ['super_admin', 'diu_wide_coordinator', 'coordinator', 'hall_coordinator', 'central_mosque_coordinator'],
  admin_roles: ['super_admin'],
  settings: ['super_admin'],
  audit_logs: ['super_admin'],
};

export interface AuthenticatedAdmin {
  userId: string;
  email: string;
  role: AdminRole;
  assignedHallId: string | null;
}

export async function requireAdminRole(
  allowedRoles: AdminRole[]
): Promise<AuthenticatedAdmin> {
  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect('/admin/login');
  }

  const adminClient = createSupabaseAdminClient();

  const { data: roleRow, error: roleError } = await adminClient
    .from('admin_roles')
    .select('role, is_active, assigned_hall_id')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .single();

  if (roleError || !roleRow) {
    console.error('RBAC check failed:', roleError?.code ?? 'missing role');
    redirect('/admin/login?error=unauthorized');
  }

  const validRoles: AdminRole[] = [
    'super_admin',
    'diu_wide_coordinator',
    'hall_coordinator',
    'central_mosque_coordinator',
    'coordinator',
    'wakeup_coordinator',
    'content_manager',
  ];
  if (!validRoles.includes(roleRow.role as AdminRole)) {
    redirect('/admin/login?error=unauthorized');
  }
  const role = roleRow.role as AdminRole;
  if (!allowedRoles.includes(role)) {
    redirect('/admin/dashboard?error=forbidden');
  }

  return {
    userId: user.id,
    email: user.email ?? '',
    role,
    assignedHallId: roleRow.assigned_hall_id,
  };
}

export function assertAdminCanAccessHall(
  admin: AuthenticatedAdmin,
  hallId: string
) {
  if (
    (admin.role === 'hall_coordinator' ||
      admin.role === 'central_mosque_coordinator') &&
    (!admin.assignedHallId || admin.assignedHallId !== hallId)
  ) {
    throw new Error('You are not authorized to manage this location.');
  }
}

export async function recordAuditLog(params: {
  actorId: string;
  actorRole: AdminRole;
  action: string;
  targetTable: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
}) {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('audit_logs').insert({
    actor_id: params.actorId,
    actor_role: params.actorRole,
    action: params.action,
    target_table: params.targetTable,
    target_id: params.targetId ?? null,
    metadata: params.metadata ?? {},
  });
  if (error) {
    throw new Error(`Unable to write the audit log: ${error.message}`);
  }
}