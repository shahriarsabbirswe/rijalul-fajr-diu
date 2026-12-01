import { cookies } from 'next/headers';
import { getAdminLocale } from '@/lib/i18n/admin';
import { AdminLoginForm } from '@/components/admin/AdminLoginForm';

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const locale = getAdminLocale((await cookies()).get('admin_locale')?.value);
  const { next } = await searchParams;
  const nextPath =
    next?.startsWith('/admin/') && !next.startsWith('//')
      ? next
      : '/admin/dashboard';

  return <AdminLoginForm locale={locale} nextPath={nextPath} />;
}
