export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading page"
      className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8"
    >
      <span className="sr-only">Loading...</span>
      <div className="grid animate-pulse grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="min-h-72 rounded-3xl border border-gold/30 bg-forest-light lg:col-span-7" />
        <div className="min-h-72 rounded-3xl border border-parchment-border bg-white p-6 lg:col-span-5">
          <div className="h-6 w-2/3 rounded bg-parchment" />
          <div className="mt-6 grid grid-cols-2 gap-3">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="h-20 rounded-xl bg-parchment" />
            ))}
          </div>
        </div>
      </div>
      <div className="mt-8 h-28 rounded-2xl border border-gold/30 bg-forest" />
      <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="h-48 rounded-2xl border border-parchment-border bg-white" />
        <div className="h-48 rounded-2xl border border-parchment-border bg-white" />
      </div>
    </div>
  );
}
