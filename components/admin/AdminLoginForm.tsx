'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getAdminMessages } from '@/lib/i18n/admin';
import { getBrandConfig, type ActiveLocale } from '@/lib/i18n/brand';
import { AdminLanguageSwitcher } from '@/components/admin/AdminLanguageSwitcher';

export function AdminLoginForm({
  locale,
  nextPath,
}: {
  locale: ActiveLocale;
  nextPath: string;
}) {
  const router = useRouter();
  const messages = getAdminMessages(locale);
  const brand = getBrandConfig(locale);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    const supabase = createSupabaseBrowserClient();
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    setLoading(false);

    if (authError) {
      setError(messages.login.invalidCredentials);
      return;
    }

    router.push(nextPath);
    router.refresh();
  }

  return (
    <main className="min-h-screen bg-forest px-4 text-parchment flex items-center justify-center">
      <div className="w-full max-w-md rounded-2xl bg-forest-light border border-gold/40 p-6 sm:p-8 space-y-6 shadow-xl">
        <div className="flex justify-end">
          <AdminLanguageSwitcher locale={locale} messages={messages.locale} />
        </div>
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-widest text-gold">
            {brand.primaryBrandName} • {brand.chapterLabel}
          </p>
          <h1 className="text-2xl font-bold">{messages.login.title}</h1>
          <p className="text-xs text-parchment/75">{messages.login.description}</p>
        </div>

        {error && (
          <div role="alert" className="rounded-xl bg-red-950/80 border border-red-400/40 px-4 py-3 text-xs text-red-100">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label htmlFor="admin-email" className="block text-xs font-semibold text-gold mb-1">
              {messages.login.email}
            </label>
            <input
              id="admin-email"
              type="email"
              required
              autoComplete="email"
              dir="ltr"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-xl bg-forest border border-gold/35 px-3.5 py-2.5 text-sm text-parchment"
            />
          </div>
          <div>
            <label htmlFor="admin-password" className="block text-xs font-semibold text-gold mb-1">
              {messages.login.password}
            </label>
            <input
              id="admin-password"
              type="password"
              required
              autoComplete="current-password"
              dir="ltr"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-xl bg-forest border border-gold/35 px-3.5 py-2.5 text-sm text-parchment"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gold py-2.5 text-sm font-bold text-forest hover:bg-gold-muted disabled:opacity-60"
          >
            {loading ? messages.login.signingIn : messages.login.signIn}
          </button>
        </form>

        <div className="pt-2 border-t border-gold/20 text-center">
          <Link href={`/${locale}`} className="text-xs text-parchment/75 hover:text-gold">
            {messages.login.returnPublic}
          </Link>
        </div>
      </div>
    </main>
  );
}
