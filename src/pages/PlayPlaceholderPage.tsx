import { Navigate } from 'react-router-dom';
import { LoadingState } from '../components/LoadingState';
import { usePlayer } from '../features/player/usePlayer';

export function PlayPlaceholderPage() {
  const { player, isLoading } = usePlayer();

  if (isLoading) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6">
        <LoadingState label="Getting your player ready…" />
      </main>
    );
  }

  if (!player) {
    return <Navigate to="/setup" replace state={{ from: '/play' }} />;
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-10">
      <section className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="text-sm font-semibold text-indigo-600">
          You’re ready, {player.displayName}!
        </p>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">
          Let’s play
        </h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Game selection is the next step. Your temporary player will stay
          ready when you refresh.
        </p>
      </section>
    </main>
  );
}
