'use client';

export default function AdminDashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-parchment p-6 text-forest">
      <div className="mx-auto max-w-xl rounded-2xl border border-red-300 bg-white p-6 space-y-4">
        <h2 className="text-lg font-bold text-red-800">
          Dashboard Action Error
        </h2>
        <p className="text-sm text-forest/85">
          {error.message || 'একটি সার্ভার এরর হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'}
        </p>
        {error.digest && (
          <p className="text-xs text-forest/60">Error Digest: {error.digest}</p>
        )}
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-xl bg-forest px-4 py-2 text-xs font-bold text-gold"
          >
            আবার চেষ্টা করুন (Retry)
          </button>
          <a
            href="/admin/dashboard"
            className="rounded-xl border border-forest px-4 py-2 text-xs font-semibold"
          >
            ড্যাশবোর্ড রিলোড করুন
          </a>
        </div>
      </div>
    </div>
  );
}
