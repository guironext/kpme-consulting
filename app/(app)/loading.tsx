/** Instant-navigation fallback for every authenticated page (sidebar stays visible). */
export default function AppLoading() {
  return (
    <div aria-hidden>
      <div className="h-7 w-56 animate-pulse rounded bg-muted" />
      <div className="mt-2 h-4 w-80 max-w-full animate-pulse rounded bg-muted" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="h-24 animate-pulse rounded-lg bg-muted" />
        <div className="h-24 animate-pulse rounded-lg bg-muted" />
        <div className="h-24 animate-pulse rounded-lg bg-muted" />
        <div className="h-24 animate-pulse rounded-lg bg-muted" />
      </div>
      <div className="mt-6 h-64 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}
