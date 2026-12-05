import { avatarLetter, SEAT_NAME, TOKENS_PER_SEAT } from './presentation';
import { LUDO_COLOR_HEX } from './LudoBoard';
import type { Color } from './engine';

type Props = {
  color: Color;
  // Null for an empty seat (no player in this game).
  title: string | null;
  isBot: boolean;
  home: number;
  active: boolean;
  // true online, false offline, null when not applicable (bots, empty seats).
  online: boolean | null;
  area: string;
};

// One seat's profile card. Shows only real data: the name passed in, the colour, and tokens home.
export function PlayerPanel({ color, title, isBot, home, active, online, area }: Props) {
  if (title === null) {
    return (
      <div className={`ludo-panel ludo-panel-empty ludo-area-${area}`} style={{ ['--seat' as string]: LUDO_COLOR_HEX[color] }}>
        <span className="ludo-empty-label">Empty seat · {SEAT_NAME[color]}</span>
      </div>
    );
  }
  const status = isBot ? 'Bot' : online === false ? 'Offline' : 'Online';
  return (
    <div
      className={`ludo-panel ludo-area-${area} ${active ? 'is-active' : ''}`}
      style={{ ['--seat' as string]: LUDO_COLOR_HEX[color] }}
      aria-current={active ? 'true' : undefined}
    >
      <div className="ludo-avatar" aria-hidden="true">
        {isBot ? <span className="ludo-bot-mark">BOT</span> : avatarLetter(title, false)}
      </div>
      <div className="ludo-panel-body">
        <p className="ludo-panel-name">{title}</p>
        <p className="ludo-panel-meta">
          {SEAT_NAME[color]} · {home}/{TOKENS_PER_SEAT} home
        </p>
        <div className="ludo-home-dots" aria-hidden="true">
          {Array.from({ length: TOKENS_PER_SEAT }, (_, i) => (
            <span key={i} className={`ludo-home-dot ${i < home ? 'is-home' : ''}`} />
          ))}
        </div>
      </div>
      <span
        className={`ludo-status ${online === false ? 'is-offline' : ''} ${isBot ? 'is-bot' : ''}`}
        title={status}
        role="img"
        aria-label={status}
      />
      {active ? <span className="ludo-turn-badge">Playing</span> : null}
    </div>
  );
}
