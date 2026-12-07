import { Link } from 'react-router-dom';
import { BuddyPlayLogo } from '../components/BuddyPlayLogo';
import { MessageBell } from '../components/MessageBell';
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
    art: '/art/card-quick-draw.webp',
  },
] as const;

const cardArt: Record<string, string> = {
  'tic-tac-toe': '/art/card-tic-tac-toe.webp',
  'connect-four': '/art/card-connect-four.webp',
  'memory-match': '/art/card-memory-match.webp',
  'dots-and-boxes': '/art/card-dots-and-boxes.webp',
  'stone-paper-scissors': '/art/card-stone-paper-scissors.webp',
  ludo: '/art/card-ludo.webp',
};

// Each card gets a colour theme and a layout size so the grid feels varied.
const cardTheme: Record<string, { tone: string; size: string; chip: string }> = {
  'tic-tac-toe': { tone: 'tangerine', size: 'wide', chip: 'Classic' },
  'connect-four': { tone: 'blue', size: 'narrow', chip: 'Strategy' },
  'memory-match': { tone: 'violet', size: 'narrow', chip: 'Memory' },
  'dots-and-boxes': { tone: 'cyan', size: 'wide', chip: 'Puzzle' },
  'stone-paper-scissors': { tone: 'mint', size: 'half', chip: 'Quick' },
  ludo: { tone: 'lemon', size: 'half', chip: 'Race' },
};

function GameCard({ game }: { game: GameCatalogEntry }) {
  const theme = cardTheme[game.id] ?? { tone: 'blue', size: 'half', chip: 'Game' };
  const sizeClass =
    theme.size === 'wide' ? 'pd-card--wide' : theme.size === 'narrow' ? 'pd-card--narrow' : 'pd-card--half';
  return (
    <article className={`pd-card pd-card--${theme.tone} ${sizeClass}`}>
      <div className="pd-card-art">
        <img src={cardArt[game.id]} alt="" loading="lazy" decoding="async" width={900} height={491} />
        <span className="pd-card-stripe" aria-hidden="true" />
      </div>
      <div className="pd-card-body">
        <div className="pd-chips">
          <span className="pd-chip pd-chip-accent">{theme.chip}</span>
          {game.modes.map((mode) => (
            <span key={mode} className="pd-chip">
              {mode}
            </span>
          ))}
        </div>
        <h3 className="pd-card-title">{game.title}</h3>
        <p className="pd-card-desc">{game.description}</p>
        <div className="pd-card-actions">
          <Link to={game.path} className="pd-btn pd-btn-tangerine">
            Play now <span aria-hidden="true">→</span>
          </Link>
          <Link to={game.multiplayerPath ?? '/rooms'} className="pd-btn pd-btn-paper">
            With a buddy
          </Link>
        </div>
      </div>
    </article>
  );
}

const steps = [
  { title: 'Choose a game', text: 'Pick from the district. Each game plays solo or with a buddy.', art: '/art/step-choose.webp' },
  { title: 'Invite a buddy', text: 'Share your room code. Your buddy needs an account to join.', art: '/art/step-invite.webp' },
  { title: 'Play and win', text: 'Take turns, race the clock, and see who ranks first.', art: '/art/step-play.webp' },
];

export function GameSelectionPage() {
  const { player } = usePlayer();
  const displayName = player?.displayName ?? 'Buddy';

  return (
    <main className="pd-home bp-page px-5 py-6 sm:px-8 sm:py-8">
      <div className="bp-enter mx-auto w-full max-w-6xl">
        <nav className="pd-nav" aria-label="Main">
          <BuddyPlayLogo />
          <div className="pd-nav-links" aria-label="Sections">
            <a className="pd-nav-link" href="#games">Games</a>
            <a className="pd-nav-link" href="#how-it-works">How it works</a>
            <a className="pd-nav-link" href="#coming-soon">Coming soon</a>
            <Link className="pd-nav-link" to="/friends">Friends</Link>
          </div>
          <div className="pd-nav-profile">
            <MessageBell />
            <Link to="/profile" className="pd-avatar" aria-label="Profile">
              {Array.from(displayName)[0]?.toUpperCase() ?? 'B'}
            </Link>
          </div>
        </nav>

        <header className="pd-hero">
          <div>
            <span className="pd-eyebrow">
              <span aria-hidden="true" className="pd-eyebrow-dot" />
              Your game night, anywhere
            </span>
            <h1>
              Pick a game.
              <span className="pd-accent block">Bring your buddy.</span>
            </h1>
            <p className="pd-lede">
              {player
                ? `Good to see you, ${player.displayName}. Jump into a quick round or invite a friend.`
                : 'Jump into a quick round or invite a friend. Log in to play with buddies.'}
            </p>
            <div className="pd-hero-actions">
              <a href="#games" className="pd-btn pd-btn-tangerine">
                Start playing <span aria-hidden="true">→</span>
              </a>
              <a href="#how-it-works" className="pd-btn pd-btn-paper">How it works</a>
              {player ? (
                <Link to="/friends" className="pd-btn pd-btn-paper">
                  Friends
                </Link>
              ) : null}
            </div>
          </div>
          <div className="pd-hero-art">
            <img src="/art/hero.webp" alt="" width={900} height={491} decoding="async" fetchPriority="high" />
          </div>
        </header>

        <section id="games" aria-labelledby="available-games">
          <div className="pd-section-head">
            <h2 id="available-games" className="pd-section-title">Available now</h2>
            <span className="pd-section-sub">{gameCatalog.length} games to play</span>
          </div>
          <div className="pd-district">
            {gameCatalog.map((game) => (
              <GameCard key={game.id} game={game} />
            ))}
          </div>
        </section>

        <section id="how-it-works" aria-labelledby="how-title">
          <div className="pd-section-head">
            <h2 id="how-title" className="pd-section-title">How it works</h2>
            <span className="pd-section-sub">Three steps to game night</span>
          </div>
          <div className="pd-steps">
            {steps.map((step, index) => (
              <article key={step.title} className="pd-step">
                {step.art ? (
                  <div className="pd-step-art">
                    <img src={step.art} alt="" loading="lazy" decoding="async" width={900} height={491} />
                  </div>
                ) : (
                  <div className="pd-step-art pd-step-art--plain" aria-hidden="true" />
                )}
                <span className="pd-step-num" aria-hidden="true">{index + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="coming-soon" className="mt-2" aria-labelledby="coming-soon-games">
          <div className="pd-section-head">
            <h2 id="coming-soon-games" className="pd-section-title">Coming soon</h2>
          </div>
          {comingSoonGames.map((game) => (
            <article key={game.id} className="pd-soon">
              <div className="pd-soon-body">
                <span className="pd-soon-tag">Coming soon</span>
                <h3 className="mt-4">{game.title}</h3>
                <p>{game.description}</p>
                <div className="pd-soon-marquee mt-4" aria-hidden="true">
                  <span>Quick draw · Sharp instincts · Quick draw · Sharp instincts</span>
                </div>
              </div>
              <div className="pd-soon-art">
                <img src={game.art} alt="" loading="lazy" decoding="async" width={900} height={491} />
              </div>
            </article>
          ))}
        </section>

        <footer className="pd-footer">
          <p>Play with friends. <strong>No signup. Just fun.</strong></p>
          <p className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2 rounded-full bg-[#70d6b0]" />
            Online play ready
          </p>
        </footer>
      </div>
    </main>
  );
}
