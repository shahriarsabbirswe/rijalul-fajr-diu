'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import '@/app/globals.css';

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const supabase = createSupabaseBrowserClient();
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    setLoading(false);

    if (authError) {
      setError('Invalid credentials or unverified account.');
      return;
    }

    router.push('/admin/dashboard');
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-forest text-parchment flex items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl bg-forest-light border border-gold/40 p-8 space-y-6 shadow-xl">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-widest text-gold">
            RIJALUL FAJR • DIU CHAPTER
          </p>
          <h1 className="text-2xl font-bold">Coordinator Portal Sign In</h1>
          <p className="text-xs text-parchment/75">
            Authorized coordinators only. Access is audited and governed by role-based permissions.
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded-xl bg-red-950/80 border border-red-400/40 px-4 py-3 text-xs text-red-100">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-gold mb-1">Email</label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl bg-forest border border-gold/35 px-3.5 py-2.5 text-sm text-parchment"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gold mb-1">Password</label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl bg-forest border border-gold/35 px-3.5 py-2.5 text-sm text-parchment"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gold py-2.5 text-sm font-bold text-forest hover:bg-gold-muted disabled:opacity-60"
          >
            {loading ? 'Signing In...' : 'Sign In'}
          </button>
        </form>

        <div className="pt-2 border-t border-gold/20 text-center">
          <Link href="/en" className="text-xs text-parchment/75 hover:text-gold">
            ← Return to Public Website
          </Link>
        </div>
      </div>
    </div>
  );
}