import { Link } from 'react-router-dom';
import { usePlayer } from '../features/player/usePlayer';

export function GameSelectionPage() {
  const { player } = usePlayer();

  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-8 sm:px-8">
      <div className="mx-auto w-full max-w-2xl">
        <header className="text-center">
          <p className="text-sm font-bold text-indigo-600">BuddyPlay</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
            Choose a game
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            {player ? `Ready when you are, ${player.displayName}.` : 'Pick a game and let’s play.'}
          </p>
        </header>

        <section className="mt-8" aria-labelledby="available-games">
          <h2 id="available-games" className="sr-only">
            Available games
          </h2>

          <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-4 border-b border-slate-100 p-5 sm:p-6">
              <div
                aria-hidden="true"
                className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-2xl font-extrabold text-indigo-700"
              >
                X O
              </div>
              <div className="min-w-0">
                <h3 className="text-xl font-bold text-slate-900">Tic-Tac-Toe</h3>
                <p className="mt-1 text-sm text-slate-600">
                  Classic 3×3. Quick, friendly rounds.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700">
                    Solo
                  </span>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700">
                    Multiplayer
                  </span>
                </div>
              </div>
            </div>
            <div className="p-5 sm:p-6">
              <Link
                to="/play/tic-tac-toe"
                className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-indigo-700"
              >
                Play Tic-Tac-Toe
              </Link>
            </div>
          </article>
        </section>

        <p className="mt-6 text-center text-sm text-slate-500">
          More games can be added after the first release.
        </p>
      </div>
    </main>
  );
}
