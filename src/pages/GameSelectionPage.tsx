import { Link } from 'react-router-dom';
import { BuddyPlayLogo, TicTacToeArt } from '../components/BuddyPlayLogo';
import { ConnectFourArt } from '../games/connect-four/ConnectFourArt';
import {
  DotsAndBoxesArt,
  LudoArt,
  MemoryMatchArt,
  StonePaperScissorsArt,
} from '../components/NewGameArt';
import { SectionHeading } from '../components/PlayerCard';
import { usePlayer } from '../features/player/usePlayer';

type GameCatalogEntry = {
  id: string;
  title: string;
  description: string;
  modes: readonly string[];
  path: string;
  // Where the "Play with a buddy" button goes. Defaults to the generic room page.
  multiplayerPath?: string;
  available: boolean;
};

const gameCatalog: readonly GameCatalogEntry[] = [
  {
    id: 'tic-tac-toe',
    title: 'Tic-Tac-Toe',
    description: 'Classic 3×3. Quick, friendly rounds.',
    modes: ['Solo', 'Multiplayer'],
    path: '/play/tic-tac-toe',
    available: true,
  },
  {
    id: 'connect-four',
    title: 'Connect Four',
    description: 'Line up four. Read your rival.',
    modes: ['Solo', 'Multiplayer'],
    path: '/play/connect-four',
    available: true,
  },
  {
    id: 'memory-match',
    title: 'Memory Match',
    description: 'Find the pairs. Remember where they were.',
    modes: ['Solo', 'Multiplayer'],
    path: '/play/memory-match',
    available: true,
  },
  {
    id: 'dots-and-boxes',
    title: 'Dots & Boxes',
    description: 'Draw lines, close boxes, keep the turn.',
    modes: ['Solo', 'Multiplayer'],
    path: '/play/dots-and-boxes',
    available: true,
  },
  {
    id: 'stone-paper-scissors',
    title: 'Stone Paper Scissors',
    description: 'Best of five. Read your buddy, pick first to three.',
    modes: ['Solo', 'Multiplayer'],
    path: '/play/stone-paper-scissors',
    available: true,
  },
  {
    id: 'ludo',
    title: 'Ludo',
    description: 'Race four tokens home. 2 to 4 players, bots if you need them.',
    modes: ['Solo', 'Multiplayer'],
    path: '/play/ludo/solo',
    multiplayerPath: '/play/ludo',
    available: true,
  },
];

const comingSoonGames = [
  {
    id: 'quick-draw',
    title: 'Quick Draw',
    description: 'Fast rounds. Sharp instincts.',
    accent: 'cyan',
  },
] as const;

function GameArt({
  gameId,
  className = '',
}: {
  gameId: string;
  className?: string;
}) {
  if (gameId === 'tic-tac-toe') {
    return <TicTacToeArt className={className} />;
  }
  if (gameId === 'connect-four') {
    return <ConnectFourArt className={className} />;
  }
  if (gameId === 'memory-match') {
    return <MemoryMatchArt className={className} />;
  }
  if (gameId === 'dots-and-boxes') {
    return <DotsAndBoxesArt className={className} />;
  }
  if (gameId === 'stone-paper-scissors') {
    return <StonePaperScissorsArt className={className} />;
  }
  if (gameId === 'ludo') {
    return <LudoArt className={className} />;
  }
  return null;
}

function AvailableGameCard({ game }: { game: GameCatalogEntry }) {
  return (
    <article className="bp-panel bp-panel-interactive overflow-hidden rounded-2xl">
      <div className="grid gap-0 sm:grid-cols-[minmax(0,1fr)_11rem]">
        <div className="p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className="bp-badge bp-badge-violet">Featured</span>
            {game.modes.map((mode) => (
              <span key={mode} className="bp-badge">
                {mode}
              </span>
            ))}
          </div>
          <h3 className="mt-4 text-2xl font-extrabold tracking-[-0.035em] text-[var(--color-bp-text)] sm:text-3xl">
            {game.title}
          </h3>
          <p className="mt-2 max-w-sm text-sm leading-6 text-[var(--color-bp-muted)]">
            {game.description}
          </p>
          <div className="mt-6 grid gap-3 sm:max-w-sm sm:grid-cols-2">
            <Link to={game.path} className="bp-button bp-button-primary">
              Play now
              <span aria-hidden="true">→</span>
            </Link>
            <Link to={game.multiplayerPath ?? '/rooms'} className="bp-button bp-button-secondary">
              Play with a buddy
            </Link>
          </div>
        </div>
        <div className="flex items-center justify-center border-t border-[var(--color-bp-border)] bg-[rgb(8_11_22/0.2)] p-5 sm:border-l sm:border-t-0">
          <GameArt gameId={game.id} className="w-full max-w-[10.5rem]" />
        </div>
      </div>
    </article>
  );
}

function ComingSoonCard({
  title,
  description,
  accent,
}: {
  title: string;
  description: string;
  accent: 'violet' | 'cyan';
}) {
  return (
    <article className="relative overflow-hidden rounded-2xl border border-[var(--color-bp-border)] bg-[rgb(18_26_45/0.44)] p-5">
      <div
        aria-hidden="true"
        className={`absolute -right-10 -top-10 size-28 rounded-full blur-3xl ${
          accent === 'violet'
            ? 'bg-[var(--color-bp-primary)] opacity-[0.09]'
            : 'bg-[var(--color-bp-cyan)] opacity-[0.07]'
        }`}
      />
      <div className="relative">
        <div className="flex items-start justify-between gap-3">
          <div
            aria-hidden="true"
            className={`flex size-11 items-center justify-center rounded-xl border ${
              accent === 'violet'
                ? 'border-[rgb(121_87_255/0.2)] bg-[rgb(121_87_255/0.08)] text-[#b8a5ff]'
                : 'border-[rgb(54_200_255/0.18)] bg-[rgb(54_200_255/0.07)] text-[var(--color-bp-cyan)]'
            }`}
          >
            <svg
              className="size-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="1.7"
            >
              <rect x="4" y="4" width="16" height="16" rx="4" />
              <path d="M8 12h8M12 8v8" strokeLinecap="round" />
            </svg>
          </div>
          <span className="bp-badge">Coming soon</span>
        </div>
        <h3 className="mt-4 text-base font-bold text-[var(--color-bp-text)]">
          {title}
        </h3>
        <p className="mt-1.5 text-sm leading-6 text-[var(--color-bp-subtle)]">
          {description}
        </p>
      </div>
    </article>
  );
}

export function GameSelectionPage() {
  const { player } = usePlayer();
  const displayName = player?.displayName ?? 'Buddy';

  return (
    <main className="bp-page px-5 py-6 sm:px-8 sm:py-8">
      <div className="bp-enter mx-auto w-full max-w-5xl">
        <nav className="flex items-center justify-between gap-4" aria-label="Main">
          <BuddyPlayLogo />
          <div className="flex items-center gap-3">
            <span className="hidden text-right sm:block">
              <span className="block max-w-40 truncate text-sm font-semibold text-[var(--color-bp-text)]">
                {displayName}
              </span>
              <span className="mt-0.5 block text-xs text-[var(--color-bp-subtle)]">
                Ready to play
              </span>
            </span>
            <span
              aria-hidden="true"
              className="bp-avatar size-10 text-sm"
            >
              {Array.from(displayName)[0]?.toUpperCase() ?? 'B'}
            </span>
          </div>
        </nav>

        <header className="pb-8 pt-12 text-center sm:pb-10 sm:pt-16">
          <span className="bp-badge bp-badge-cyan">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-[var(--color-bp-cyan)]"
            />
            Your game night, anywhere
          </span>
          <h1 className="mx-auto mt-5 max-w-2xl text-4xl font-extrabold tracking-[-0.05em] text-[var(--color-bp-text)] sm:text-5xl">
            Pick a game.
            <span className="block text-[#b8a5ff]">Bring your buddy.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-lg text-sm leading-6 text-[var(--color-bp-muted)] sm:text-base">
            {player
              ? `Good to see you, ${player.displayName}. Jump into a quick round or invite a friend.`
              : 'Jump into a quick round or invite a friend. No account needed.'}
          </p>
        </header>

        <section aria-labelledby="available-games">
          <SectionHeading
            title="Available now"
            action={
              <span className="text-xs text-[var(--color-bp-subtle)]">
                {gameCatalog.length} game
              </span>
            }
          />
          <div className="mt-4 space-y-4">
            {gameCatalog.map((game) => (
              <AvailableGameCard key={game.id} game={game} />
            ))}
          </div>
        </section>

        <section className="mt-10" aria-labelledby="coming-soon-games">
          <SectionHeading title="Coming soon" />
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {comingSoonGames.map((game) => (
              <ComingSoonCard key={game.id} {...game} />
            ))}
          </div>
        </section>

        <footer className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-[var(--color-bp-border)] py-6 text-xs text-[var(--color-bp-subtle)] sm:flex-row">
          <p>Play with friends. No signup. Just fun.</p>
          <p className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-[var(--color-bp-success)]"
            />
            Online play ready
          </p>
        </footer>
      </div>
    </main>
  );
}