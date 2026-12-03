import type { ComponentType } from 'react';
import { Link } from 'react-router-dom';
import {
  DotsAndBoxesArt,
  MemoryMatchArt,
  StonePaperScissorsArt,
} from '../components/NewGameArt';
import type { GameId } from '../features/rooms/types';
import { GAME_META } from '../features/matches/gameMeta';

type DetailConfig = {
  art: ComponentType<{ className?: string }>;
  badgeClass: string;
  headingClass: string;
  rules: readonly string[];
  intro: string;
  size: string;
};

const CONFIG: Partial<Record<GameId, DetailConfig>> = {
  'memory-match': {
    art: MemoryMatchArt,
    badgeClass: 'border-[rgb(121_87_255/0.45)] bg-[rgb(121_87_255/0.14)] text-[#ddd6fe]',
    headingClass: 'text-[#c4b5fd]',
    size: '4 × 4 cards',
    intro: 'Flip two cards at a time. Find pairs before your buddy does. The player with the most pairs wins.',
    rules: [
      'Flip one card, then a second. Matching symbols stay face up and score you a pair.',
      'A match keeps your turn. A mismatch hides the cards and passes the turn.',
      'When every card is matched, the most pairs wins. Equal pairs is a draw.',
    ],
  },
  'dots-and-boxes': {
    art: DotsAndBoxesArt,
    badgeClass: 'border-[rgb(45_212_191/0.45)] bg-[rgb(45_212_191/0.14)] text-[#99f6e4]',
    headingClass: 'text-[#5eead4]',
    size: '5 × 5 dots',
    intro: 'Draw lines between dots. Close a box and you claim it and play again. Most boxes wins.',
    rules: [
      'Take turns drawing one line between two neighbouring dots.',
      'Close a box with its fourth side to claim it. Closing a box keeps your turn.',
      'When all 16 boxes are claimed, the most boxes wins. Equal boxes is a draw.',
    ],
  },
  'stone-paper-scissors': {
    art: StonePaperScissorsArt,
    badgeClass: 'border-[rgb(251_146_60/0.45)] bg-[rgb(251_146_60/0.14)] text-[#fed7aa]',
    headingClass: 'text-[#fdba74]',
    size: 'Best of five',
    intro: 'Both players pick at the same time. First to three round wins takes the match.',
    rules: [
      'Stone beats scissors, scissors beats paper, paper beats stone.',
      'Picks stay hidden until both players have chosen.',
      'A tied round is played again and does not count. First to three round wins takes the match.',
    ],
  },
};

export function NewGameDetailPage({ gameId }: { gameId: GameId }) {
  const config = CONFIG[gameId];
  const meta = GAME_META[gameId];
  if (!config) return null;
  const Art = config.art;

  return (
    <main className="bp-page px-5 py-6 sm:px-8 sm:py-8">
      <div className="bp-enter mx-auto w-full max-w-xl">
        <Link to="/play" className="bp-link">
          <span aria-hidden="true">←</span>
          All games
        </Link>

        <header className="mt-6 text-center">
          <Art className="mx-auto w-40 sm:w-48" />
          <span
            className={`mt-6 inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] ${config.badgeClass}`}
          >
            {config.size}
          </span>
          <h1 className="mt-4 text-4xl font-extrabold tracking-[-0.045em] text-[var(--color-bp-text)]">
            {meta.title}
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[var(--color-bp-muted)] sm:text-base">
            {config.intro}
          </p>
        </header>

        <section className="bp-panel mt-8 rounded-2xl p-5 sm:p-6" aria-labelledby={`${gameId}-rules`}>
          <h2 id={`${gameId}-rules`} className={`text-base font-bold ${config.headingClass}`}>
            How to play
          </h2>
          <ol className="mt-5 space-y-4">
            {config.rules.map((rule, index) => (
              <li key={rule} className="flex gap-3.5">
                <span
                  aria-hidden="true"
                  className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-[var(--color-bp-border-strong)] bg-[rgb(255_255_255/0.04)] text-xs font-bold text-[var(--color-bp-text)]"
                >
                  {index + 1}
                </span>
                <span className="pt-0.5 text-sm leading-6 text-[var(--color-bp-muted)]">{rule}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-6 space-y-3" aria-label="Choose a mode">
          <Link to={`/play/${gameId}/solo`} className="bp-panel bp-panel-interactive flex items-center justify-between gap-4 rounded-2xl p-5">
            <span>
              <span className="block text-base font-bold text-[var(--color-bp-text)]">Play solo</span>
              <span className="mt-1 block text-sm text-[var(--color-bp-muted)]">Medium Buddy computer. Start right away.</span>
            </span>
            <span aria-hidden="true" className="text-xl text-[var(--color-bp-text)]">→</span>
          </Link>
          <Link to={`/rooms?game=${gameId}`} className="bp-panel bp-panel-interactive flex items-center justify-between gap-4 rounded-2xl p-5">
            <span>
              <span className="block text-base font-bold text-[var(--color-bp-text)]">Play with a buddy</span>
              <span className="mt-1 block text-sm text-[var(--color-bp-muted)]">Create a room and share the code.</span>
            </span>
            <span aria-hidden="true" className="text-xl text-[var(--color-bp-text)]">→</span>
          </Link>
        </section>
      </div>
    </main>
  );
}
