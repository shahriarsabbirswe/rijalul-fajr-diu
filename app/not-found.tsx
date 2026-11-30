import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="min-h-screen bg-parchment text-forest flex flex-col items-center justify-center px-4 text-center space-y-4">
      <p className="text-xs font-bold uppercase tracking-widest text-olive">404</p>
      <h1 className="text-3xl font-bold">Page Not Found</h1>
      <p className="text-sm text-forest/75 max-w-md">
        The page you requested does not exist or may have been moved.
      </p>
      <Link
        href="/en"
        className="rounded-xl bg-forest px-5 py-2.5 text-sm font-semibold text-gold"
      >
        Return Home
      </Link>
    </main>
  );
}
