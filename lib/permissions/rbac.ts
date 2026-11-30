import { redirect } from 'next/navigation';
import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase/server';

export type AdminRole =
  | 'super_admin'
  | 'coordinator'
  | 'wakeup_coordinator'
  | 'content_manager';

export const MODULE_PERMISSIONS: Record<string, AdminRole[]> = {
  overview: ['super_admin', 'coordinator', 'wakeup_coordinator', 'content_manager'],
  participants: ['super_admin', 'coordinator'],
  registrations: ['super_admin', 'coordinator'],
  wakeup: ['super_admin', 'coordinator', 'wakeup_coordinator'],
  room_consent: ['super_admin', 'wakeup_coordinator'],
  activities: ['super_admin', 'coordinator', 'content_manager'],
  events: ['super_admin', 'coordinator', 'content_manager'],
  announcements: ['super_admin', 'coordinator', 'content_manager'],
  volunteers: ['super_admin', 'coordinator'],
  feedback: ['super_admin', 'coordinator', 'wakeup_coordinator'],
  prayer_times: ['super_admin', 'coordinator'],
  reports: ['super_admin', 'coordinator'],
  admin_roles: ['super_admin'],
  settings: ['super_admin'],
  audit_logs: ['super_admin'],
};

export interface AuthenticatedAdmin {
  userId: string;
  email: string;
  role: AdminRole;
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
    .select('role, is_active')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .single();

  if (roleError || !roleRow) {
    console.error('RBAC check failed:', roleError?.code ?? 'missing role');
    redirect('/admin/login?error=unauthorized');
  }

  const validRoles: AdminRole[] = [
    'super_admin',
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

  return { userId: user.id, email: user.email ?? '', role };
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