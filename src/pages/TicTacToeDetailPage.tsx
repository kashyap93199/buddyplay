import { Link } from 'react-router-dom';
import { TicTacToeArt } from '../components/BuddyPlayLogo';

const rules = [
  'Get three of your marks in a row, column, or diagonal.',
  'X always goes first. Players take turns placing one mark.',
  'Choose an empty square. The round ends in a win or a draw.',
];

export function TicTacToeDetailPage() {
  return (
    <main className="bp-page px-5 py-6 sm:px-8 sm:py-8">
      <div className="bp-enter mx-auto w-full max-w-xl">
        <Link to="/play" className="bp-link">
          <span aria-hidden="true">←</span>
          All games
        </Link>

        <header className="mt-6 text-center">
          <TicTacToeArt className="mx-auto w-28 sm:w-32" />
          <span className="bp-badge bp-badge-violet mt-6">Classic 3×3</span>
          <h1 className="mt-4 text-4xl font-extrabold tracking-[-0.045em] text-[var(--color-bp-text)]">
            Tic-Tac-Toe
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[var(--color-bp-muted)] sm:text-base">
            The classic game of Xs and Os. Play solo against Buddy or invite a
            friend into your room.
          </p>
        </header>

        <section
          className="bp-panel mt-8 rounded-2xl p-5 sm:p-6"
          aria-labelledby="rules-heading"
        >
          <div className="flex items-center justify-between gap-4">
            <h2
              id="rules-heading"
              className="text-base font-bold text-[var(--color-bp-text)]"
            >
              How to play
            </h2>
            <span className="bp-badge">Quick rules</span>
          </div>
          <ol className="mt-5 space-y-4">
            {rules.map((rule, index) => (
              <li key={rule} className="flex gap-3.5">
                <span
                  aria-hidden="true"
                  className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-[rgb(121_87_255/0.24)] bg-[rgb(121_87_255/0.1)] text-xs font-bold text-[#c7b8ff]"
                >
                  {index + 1}
                </span>
                <span className="pt-0.5 text-sm leading-6 text-[var(--color-bp-muted)]">
                  {rule}
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-6 space-y-3" aria-label="Choose a mode">
          <h2 className="sr-only">Choose a mode</h2>
          <Link
            to="/play/tic-tac-toe/solo"
            className="bp-panel bp-panel-interactive group block rounded-2xl p-5"
          >
            <span className="flex items-center gap-4">
              <span
                aria-hidden="true"
                className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-[rgb(121_87_255/0.28)] bg-[rgb(121_87_255/0.12)] text-xl font-extrabold text-[#b8a5ff]"
              >
                X
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="text-base font-bold text-[var(--color-bp-text)]">
                    Single Player
                  </span>
                  <span className="bp-badge bp-badge-violet">Solo</span>
                </span>
                <span className="mt-1 block text-sm text-[var(--color-bp-muted)]">
                  Play against the computer. You are X.
                </span>
              </span>
              <span
                aria-hidden="true"
                className="text-xl text-[var(--color-bp-subtle)] transition-transform duration-150 group-hover:translate-x-1 group-hover:text-[var(--color-bp-text)]"
              >
                →
              </span>
            </span>
          </Link>

          <Link
            to="/rooms"
            className="bp-panel bp-panel-interactive group block rounded-2xl p-5"
          >
            <span className="flex items-center gap-4">
              <span
                aria-hidden="true"
                className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-[rgb(54_200_255/0.24)] bg-[rgb(54_200_255/0.08)] text-xl font-extrabold text-[var(--color-bp-cyan)]"
              >
                O
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="text-base font-bold text-[var(--color-bp-text)]">
                    Multiplayer
                  </span>
                  <span className="bp-badge bp-badge-cyan">2 players</span>
                </span>
                <span className="mt-1 block text-sm text-[var(--color-bp-muted)]">
                  Create a room or join with a buddy’s code.
                </span>
              </span>
              <span
                aria-hidden="true"
                className="text-xl text-[var(--color-bp-subtle)] transition-transform duration-150 group-hover:translate-x-1 group-hover:text-[var(--color-bp-text)]"
              >
                →
              </span>
            </span>
          </Link>
        </section>
      </div>
    </main>
  );
}