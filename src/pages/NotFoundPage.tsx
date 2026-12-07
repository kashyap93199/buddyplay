import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <main className="pd-game bp-page flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-xl font-semibold">We could not find that page.</h1>
      <Link to="/login" className="rounded-full border px-5 py-2 font-medium">
        Back to start
      </Link>
    </main>
  );
}
