export function FoundationPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-6 py-12">
      <section
        className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm"
        aria-labelledby="page-title"
      >
        <p className="mb-3 text-sm font-semibold text-indigo-600">
          No account needed
        </p>
        <h1
          id="page-title"
          className="text-3xl font-bold tracking-tight text-slate-900"
        >
          BuddyPlay
        </h1>
        <p className="mt-3 text-base leading-7 text-slate-600">
          Play with friends. No signup. Just fun.
        </p>
      </section>
    </main>
  );
}