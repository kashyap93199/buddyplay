import { Link } from 'react-router-dom';

export type DetailTone = 'tangerine' | 'blue' | 'violet' | 'cyan' | 'mint';

export type DetailMode = {
  to: string;
  title: string;
  description: string;
  badge: string;
  glyph: string;
  tone: DetailTone;
};

type GameDetailProps = {
  gameId: string;
  art: string;
  kicker: string;
  title: string;
  intro: string;
  rules: readonly string[];
  modes: readonly DetailMode[];
};

// The "Play now" landing screen for a game. Same district look as the homepage.
export function GameDetail({ gameId, art, kicker, title, intro, rules, modes }: GameDetailProps) {
  return (
    <main className={`pd-game pd-game--${gameId} bp-page px-5 py-6 sm:px-8 sm:py-8`}>
      <div className="pd-detail bp-enter mx-auto w-full max-w-xl">
        <Link to="/play" className="pd-back">
          <span aria-hidden="true">←</span> All games
        </Link>

        <header className="pd-detail-head">
          <div className="pd-detail-art">
            <img src={art} alt="" width={900} height={491} decoding="async" />
          </div>
          <span className="pd-chip pd-chip-accent">{kicker}</span>
          <h1>{title}</h1>
          <p>{intro}</p>
        </header>

        <section className="pd-rules" aria-labelledby={`${gameId}-rules`}>
          <h2 id={`${gameId}-rules`}>How to play</h2>
          <ol>
            {rules.map((rule, index) => (
              <li key={rule}>
                <span className="pd-rule-num" aria-hidden="true">
                  {index + 1}
                </span>
                <span>{rule}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="pd-modes" aria-label="Choose a mode">
          {modes.map((mode) => (
            <Link key={mode.to} to={mode.to} className={`pd-mode pd-mode--${mode.tone}`}>
              <span className="pd-mode-glyph" aria-hidden="true">
                {mode.glyph}
              </span>
              <span className="pd-mode-body">
                <span className="pd-mode-title">
                  {mode.title}
                  <span className="pd-chip">{mode.badge}</span>
                </span>
                <span className="pd-mode-desc">{mode.description}</span>
              </span>
              <span className="pd-mode-arrow" aria-hidden="true">
                →
              </span>
            </Link>
          ))}
        </section>

        <Link
          to={gameId === 'ludo' ? '/play/ludo' : `/rooms?game=${gameId}`}
          className="pd-mode pd-mode--mint mt-5"
        >
          <span className="pd-mode-glyph" aria-hidden="true">
            ✉
          </span>
          <span className="pd-mode-body">
            <span className="pd-mode-title">Invite a buddy</span>
            <span className="pd-mode-desc">Choose an online friend. A new room for this game will be created and the invite will be sent to them.</span>
          </span>
          <span className="pd-mode-arrow" aria-hidden="true">
            →
          </span>
        </Link>
      </div>
    </main>
  );
}
