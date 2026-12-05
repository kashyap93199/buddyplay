import { useEffect, useState } from 'react';

type Props = {
  // Last rolled value, or null before the first roll of a game.
  value: number | null;
  // Increases on every roll, so the tumble plays even when the same number comes up twice.
  rollId: number;
  disabled?: boolean;
  onRoll: () => void;
};

// Pip positions on a 3 x 3 grid.
const PIPS: Record<number, ReadonlyArray<readonly [number, number]>> = {
  0: [],
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};

const TUMBLE_TICKS = 6;
const TUMBLE_MS = 70; // 6 x 70 ms = 420 ms

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function randomFace(): number {
  return 1 + Math.floor(Math.random() * 6);
}

// The face shown while tumbling is random. The final face is always the server or engine value.
export function Dice({ value, rollId, disabled = false, onRoll }: Props) {
  const [face, setFace] = useState<number>(value ?? 0);
  const [spin, setSpin] = useState(0);
  const [tumbling, setTumbling] = useState(false);
  const [settleKey, setSettleKey] = useState(0);

  useEffect(() => {
    if (value === null) {
      setFace(0);
      return;
    }
    if (rollId === 0 || reducedMotion()) {
      setFace(value);
      return;
    }
    setTumbling(true);
    let ticks = 0;
    const timer = window.setInterval(() => {
      ticks += 1;
      if (ticks >= TUMBLE_TICKS) {
        window.clearInterval(timer);
        setFace(value);
        setSpin(0);
        setTumbling(false);
        setSettleKey((key) => key + 1); // restarts the bounce
      } else {
        setFace(randomFace());
        setSpin(ticks % 2 === 1 ? 90 : -60);
      }
    }, TUMBLE_MS);
    return () => window.clearInterval(timer);
    // rollId changes on every roll; value alone would miss a repeated number.
  }, [rollId, value]);

  const label = value === null ? 'Roll the dice' : `Dice showed ${value}. Roll the dice`;
  return (
    <button
      type="button"
      onClick={onRoll}
      disabled={disabled}
      aria-label={label}
      className="ludo-dice-btn"
    >
      <span className="ludo-die-stage" aria-hidden="true">
        <span
          className={`ludo-die ${tumbling ? 'is-tumbling' : ''}`}
          style={{ transform: `rotate(${spin}deg)` }}
        >
          <span key={settleKey} className={settleKey > 0 && !tumbling ? 'ludo-die-face ludo-die-settle' : 'ludo-die-face'}>
            <svg viewBox="0 0 3 3" width="100%" height="100%">
              <defs>
                <linearGradient id="ludo-die-grad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#ffffff" />
                  <stop offset="1" stopColor="#dbe4f5" />
                </linearGradient>
                <radialGradient id="ludo-pip-grad" cx="0.35" cy="0.3" r="0.8">
                  <stop offset="0" stopColor="#4b5563" />
                  <stop offset="1" stopColor="#0b1220" />
                </radialGradient>
              </defs>
              <rect x="0" y="0" width="3" height="3" rx="0.55" fill="url(#ludo-die-grad)" stroke="#94a3b8" strokeWidth="0.04" />
              {(PIPS[face] ?? []).map(([x, y]) => (
                <circle key={`${x}-${y}`} cx={x + 0.5} cy={y + 0.5} r="0.29" fill="url(#ludo-pip-grad)" />
              ))}
              {value === null ? (
                <text x="1.5" y="1.75" fontSize="0.42" fontWeight="800" textAnchor="middle" fill="#334155" letterSpacing="0.02">
                  ROLL
                </text>
              ) : null}
            </svg>
          </span>
        </span>
      </span>
    </button>
  );
}
