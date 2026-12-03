import { Link } from 'react-router-dom';
import { ConnectFourArt } from '../games/connect-four/ConnectFourArt';

const rules = [
  'Take turns dropping a disc into any column that still has space.',
  'Discs fall to the lowest empty slot in that column.',
  'Line up four of your discs in a row, column, or diagonal to win.',
];

export function ConnectFourDetailPage() {
  return (
    <main className="bp-page px-5 py-6 sm:px-8 sm:py-8">
      <div className="bp-enter mx-auto w-full max-w-xl">
        <Link to="/play" className="bp-link">
          <span aria-hidden="true">←</span>
          All games
        </Link>

        <header className="mt-6 text-center">
          <ConnectFourArt className="mx-auto w-40 sm:w-48" />
          <span className="mt-6 inline-flex items-center rounded-full border border-[rgb(255_93_108/0.4)] bg-[rgb(255_93_108/0.12)] px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-[#ffb3bb]">
            7 × 6 board
          </span>
          <h1 className="mt-4 text-4xl font-extrabold tracking-[-0.045em] text-[var(--color-bp-text)]">
            Connect Four
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[var(--color-bp-muted)] sm:text-base">
            Drop discs, block your buddy, and line up four first. Play solo against
            Buddy or invite a friend into your room.
          </p>
        </header>

        <section
          className="bp-panel mt-8 rounded-2xl p-5 sm:p-6"
          aria-labelledby="c4-rules-heading"
        >
          <h2
            id="c4-rules-heading"
            className="text-base font-bold text-[var(--color-bp-text)]"
          >
            How to play
          </h2>
          <ol className="mt-5 space-y-4">
            {rules.map((rule, index) => (
              <li key={rule} className="flex gap-3.5">
                <span
                  aria-hidden="true"
                  className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-[rgb(255_224_102/0.35)] bg-[rgb(255_224_102/0.12)] text-xs font-bold text-[#ffe066]"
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
            to="/play/connect-four/solo"
            className="bp-panel bp-panel-interactive group block rounded-2xl p-5"
          >
            <span className="flex items-center gap-4">
              <span
                aria-hidden="true"
                className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-[rgb(255_93_108/0.4)] bg-[rgb(255_93_108/0.14)] text-xl font-extrabold text-[#ff8a95]"
              >
                R
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="text-base font-bold text-[var(--color-bp-text)]">
                    Single Player
                  </span>
                  <span className="bp-badge bp-badge-rose">Solo</span>
                </span>
                <span className="mt-1 block text-sm text-[var(--color-bp-muted)]">
                  Play against Buddy at medium difficulty. You are red and go first.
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
            to="/rooms?game=connect-four"
            className="bp-panel bp-panel-interactive group block rounded-2xl p-5"
          >
            <span className="flex items-center gap-4">
              <span
                aria-hidden="true"
                className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-[rgb(255_224_102/0.4)] bg-[rgb(255_224_102/0.12)] text-xl font-extrabold text-[#ffe066]"
              >
                Y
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
