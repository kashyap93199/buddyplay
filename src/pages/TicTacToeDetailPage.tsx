import { Link } from 'react-router-dom';

const rules = [
  'Get three of your marks in a row, column, or diagonal.',
  'X always goes first. Players take turns placing one mark.',
  'Choose an empty square. The round ends in a win or a draw.',
];

export function TicTacToeDetailPage() {
  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-8 sm:px-8">
      <div className="mx-auto w-full max-w-xl">
        <Link
          to="/play"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-indigo-700 hover:text-indigo-900"
        >
          ← All games
        </Link>

        <header className="mt-3 text-center">
          <div
            aria-hidden="true"
            className="mx-auto flex size-20 items-center justify-center rounded-2xl bg-indigo-100 text-3xl font-extrabold text-indigo-700"
          >
            X O
          </div>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
            Tic-Tac-Toe
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            The classic game of Xs and Os. Play solo or invite a buddy.
          </p>
        </header>

        <section
          className="mt-7 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
          aria-labelledby="rules-heading"
        >
          <h2 id="rules-heading" className="text-lg font-bold text-slate-900">
            How to play
          </h2>
          <ul className="mt-4 space-y-3">
            {rules.map((rule, index) => (
              <li key={rule} className="flex gap-3 text-sm leading-6 text-slate-600">
                <span
                  aria-hidden="true"
                  className="flex size-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700"
                >
                  {index + 1}
                </span>
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-6 space-y-3" aria-label="Choose a mode">
          <Link
            to="/play/tic-tac-toe/solo"
            className="block rounded-xl border border-indigo-600 bg-indigo-600 p-5 text-white shadow-sm transition-colors duration-150 hover:bg-indigo-700"
          >
            <span className="block text-base font-bold">Single Player</span>
            <span className="mt-1 block text-sm text-indigo-100">
              Play against the computer. You are X.
            </span>
          </Link>

          <Link
            to="/rooms"
            className="block rounded-xl border border-slate-300 bg-white p-5 shadow-sm transition-colors duration-150 hover:border-indigo-400 hover:bg-indigo-50"
          >
            <span className="block text-base font-bold text-slate-900">
              Multiplayer
            </span>
            <span className="mt-1 block text-sm text-slate-600">
              Create a room or join with a buddy’s code.
            </span>
          </Link>
        </section>
      </div>
    </main>
  );
}
