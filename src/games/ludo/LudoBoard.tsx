import type { Color } from './engine';
import {
  SAFE_SQUARES,
  START_SQUARE,
  TRACK_POINTS,
  TURNS,
  homeLaneCells,
  tokenPoint,
  type Point,
} from './board';

export const LUDO_COLOR_HEX: Record<Color, string> = {
  red: '#e53935',
  green: '#43a047',
  yellow: '#f9a825',
  blue: '#1e88e5',
};

const TINT: Record<Color, string> = {
  red: '#fde0de',
  green: '#dcf2dd',
  yellow: '#fff3c4',
  blue: '#d9ebfb',
};

export type LudoBoardPlayer = { color: Color; tokens: number[] };

type Props = {
  players: LudoBoardPlayer[];
  // Token indexes (0..3) the viewer may move right now. Only for movableColor.
  movable?: number[];
  movableColor?: Color | null;
  onPickToken?: (token: number) => void;
  // Colour of whoever's turn it is. Its tokens get a soft ring.
  activeColor?: Color | null;
};

const TOKEN_RADIUS = 0.36;

// Offsets for tokens that share one cell, so they stay visible.
function stackOffset(index: number, count: number): Point {
  if (count <= 1) return { x: 0, y: 0 };
  const angle = (index / count) * Math.PI * 2 + Math.PI / 4;
  return { x: Math.cos(angle) * 0.2, y: Math.sin(angle) * 0.2 };
}

function cellRect(p: Point) {
  return { x: p.x - 0.5, y: p.y - 0.5, width: 1, height: 1 };
}

export function LudoBoard({
  players,
  movable = [],
  movableColor = null,
  onPickToken,
  activeColor = null,
}: Props) {
  const safe = new Set(SAFE_SQUARES);
  const startSquares = new Map<number, Color>(
    (Object.keys(START_SQUARE) as Color[]).map((color) => [START_SQUARE[color], color]),
  );

  // Work out every token's drawn point, grouping tokens that share a cell.
  const drawn: Array<{
    color: Color;
    token: number;
    base: Point;
    count: number;
    index: number;
  }> = [];
  for (const player of players) {
    const groups = new Map<string, number>();
    for (const progress of player.tokens) {
      if (progress >= 0 && progress < 56) {
        const p = tokenPoint(player.color, progress);
        const k = `${p.x},${p.y}`;
        groups.set(k, (groups.get(k) ?? 0) + 1);
      }
    }
    const seen = new Map<string, number>();
    player.tokens.forEach((progress, token) => {
      const p = tokenPoint(player.color, progress, token);
      const k = `${p.x},${p.y}`;
      const isBase = progress === -1;
      const count = isBase ? 1 : (groups.get(k) ?? 1);
      const index = isBase ? 0 : (seen.get(k) ?? 0);
      if (!isBase) seen.set(k, index + 1);
      drawn.push({ color: player.color, token, base: p, count, index });
    });
  }

  return (
    <svg
      viewBox="0 0 15 15"
      role="img"
      aria-label="Ludo board"
      className="mx-auto block aspect-square w-full max-w-[560px] select-none"
    >
      <rect x="0" y="0" width="15" height="15" rx="0.4" fill="#fffaf0" />

      {/* Arms */}
      <rect x="6" y="0" width="3" height="6" fill={TINT.red} />
      <rect x="9" y="6" width="6" height="3" fill={TINT.green} />
      <rect x="6" y="9" width="3" height="6" fill={TINT.yellow} />
      <rect x="0" y="6" width="6" height="3" fill={TINT.blue} />

      {/* Yards: red's layout rotated for each colour */}
      {(Object.keys(TURNS) as Color[]).map((color) => (
        <g key={`yard-${color}`} transform={`rotate(${TURNS[color] * 90} 7.5 7.5)`}>
          <rect x="0" y="0" width="6" height="6" fill={TINT[color]} />
          <rect x="0.9" y="0.9" width="4.2" height="4.2" rx="0.6" fill="#ffffff" opacity="0.7" />
        </g>
      ))}

      {/* Track */}
      {TRACK_POINTS.map((p, square) => {
        const rect = cellRect(p);
        const owner = startSquares.get(square);
        const isStar = safe.has(square) && !owner;
        const fill = owner ? LUDO_COLOR_HEX[owner] : '#ffffff';
        return (
          <g key={`track-${square}`}>
            <rect
              {...rect}
              fill={fill}
              stroke="#d8ccae"
              strokeWidth="0.04"
            />
            {isStar ? (
              <text
                x={p.x}
                y={p.y + 0.16}
                fontSize="0.6"
                textAnchor="middle"
                fill="#c79100"
              >
                ★
              </text>
            ) : null}
          </g>
        );
      })}

      {/* Home lanes */}
      {(Object.keys(TURNS) as Color[]).map((color) =>
        homeLaneCells(color).map((p, i) => (
          <rect
            key={`home-${color}-${i}`}
            {...cellRect(p)}
            fill={LUDO_COLOR_HEX[color]}
            opacity="0.85"
            stroke="#ffffff"
            strokeWidth="0.04"
          />
        )),
      )}

      {/* Centre: one triangle per colour, pointing at its home lane */}
      <polygon points="6,6 9,6 7.5,7.5" fill={LUDO_COLOR_HEX.red} />
      <polygon points="9,6 9,9 7.5,7.5" fill={LUDO_COLOR_HEX.green} />
      <polygon points="9,9 6,9 7.5,7.5" fill={LUDO_COLOR_HEX.yellow} />
      <polygon points="6,9 6,6 7.5,7.5" fill={LUDO_COLOR_HEX.blue} />

      {/* Tokens */}
      {drawn.map(({ color, token, base, count, index }) => {
        const offset = stackOffset(index, count);
        const cx = base.x + offset.x;
        const cy = base.y + offset.y;
        const isMovable = movableColor === color && movable.includes(token);
        const isActive = activeColor === color;
        return (
          <g
            key={`token-${color}-${token}`}
            role={isMovable ? 'button' : undefined}
            tabIndex={isMovable ? 0 : undefined}
            aria-label={isMovable ? `Move ${color} token ${token + 1}` : undefined}
            onClick={isMovable && onPickToken ? () => onPickToken(token) : undefined}
            onKeyDown={
              isMovable && onPickToken
                ? (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onPickToken(token);
                    }
                  }
                : undefined
            }
            style={{ cursor: isMovable ? 'pointer' : 'default' }}
          >
            {isMovable ? (
              <circle cx={cx} cy={cy} r={TOKEN_RADIUS + 0.12} fill="none" stroke="#111827" strokeWidth="0.07" strokeDasharray="0.12 0.08" />
            ) : null}
            {isActive && !isMovable ? (
              <circle cx={cx} cy={cy} r={TOKEN_RADIUS + 0.06} fill="none" stroke={LUDO_COLOR_HEX[color]} strokeWidth="0.05" opacity="0.6" />
            ) : null}
            <circle
              cx={cx}
              cy={cy}
              r={TOKEN_RADIUS}
              fill={LUDO_COLOR_HEX[color]}
              stroke="#ffffff"
              strokeWidth="0.09"
            />
            <text x={cx} y={cy + 0.14} fontSize="0.34" textAnchor="middle" fill="#ffffff" fontWeight="700">
              {token + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
