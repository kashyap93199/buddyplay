// Shared end-of-game celebration. Used by every game so the win, loss, and
// draw screens look the same. Pass winnerName for a win, or null for a draw.
// Decorative confetti is hidden for users who prefer reduced motion.
import type { CSSProperties } from 'react';

export type CelebrationAccent = 'violet' | 'cyan' | 'orange' | 'lime' | 'rose' | 'teal';

type VictoryCelebrationProps = {
  winnerName: string | null;
  isViewerWinner: boolean;
  accent?: CelebrationAccent;
  subtitle?: string;
};

const CONFETTI_COUNT = 28;
const CONFETTI_COLORS = ['#f5c542', '#7957ff', '#20d4ff', '#ff7a59', '#4ade80', '#f472b6'];

// Deterministic positions so the markup is stable across renders.
const confetti = Array.from({ length: CONFETTI_COUNT }, (_, index) => ({
  left: `${(index * 37) % 100}%`,
  delay: `${((index * 53) % 90) / 100}s`,
  duration: `${2.2 + ((index * 17) % 14) / 10}s`,
  color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
  rotate: `${(index * 61) % 360}deg`,
}));

export function VictoryCelebration({
  winnerName,
  isViewerWinner,
  accent = 'violet',
  subtitle,
}: VictoryCelebrationProps) {
  const isDraw = winnerName === null;
  const heading = isDraw
    ? 'Draw!'
    : isViewerWinner
      ? `${winnerName} wins! You did it.`
      : `${winnerName} wins this round.`;
  const badge = isDraw ? 'Draw' : isViewerWinner ? 'Victory' : 'Defeat';

  return (
    <section
      className={`bp-victory bp-victory-${accent} relative mt-5 overflow-hidden rounded-2xl p-6 text-center`}
      aria-label="Final result"
    >
      {!isDraw && isViewerWinner ? (
        <div className="bp-confetti" aria-hidden="true">
          {confetti.map((piece, index) => (
            <span
              key={index}
              className="bp-confetti-piece"
              style={
                {
                  left: piece.left,
                  animationDelay: piece.delay,
                  animationDuration: piece.duration,
                  backgroundColor: piece.color,
                  '--bp-rotate': piece.rotate,
                } as CSSProperties
              }
            />
          ))}
        </div>
      ) : null}

      <span className="bp-badge bp-victory-badge">{badge}</span>
      <h2
        className="bp-victory-title relative mt-3 text-2xl font-extrabold tracking-[-0.03em] text-[var(--color-bp-text)]"
        role="status"
      >
        {heading}
      </h2>
      {subtitle ? (
        <p className="relative mt-2 text-sm text-[var(--color-bp-muted)]">{subtitle}</p>
      ) : null}
    </section>
  );
}
