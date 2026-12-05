import type { Color } from './engine';
import {
  FINISH,
  START_SQUARE,
  STAR_SQUARES,
  TRACK_POINTS,
  TURNS,
  homeLaneCells,
  tokenPoint,
  type Point,
} from './board';
import type { Burst } from './presentation';

export const LUDO_COLOR_HEX: Record<Color, string> = {
  red: '#e53935',
  green: '#43a047',
  yellow: '#fbc02d',
  blue: '#1e88e5',
};

const LIGHT: Record<Color, string> = { red: '#ff9e94', green: '#a5e8aa', yellow: '#fff59d', blue: '#a6d8ff' };
const DARK: Record<Color, string> = { red: '#7f1d1d', green: '#14532d', yellow: '#8a5a00', blue: '#0b3c80' };
const ARM_TINT: Record<Color, string> = { red: '#ffd9d5', green: '#d6f2d8', yellow: '#fff3c4', blue: '#d4e9ff' };

export type LudoBoardPlayer = { color: Color; tokens: number[] };

type Props = {
  players: LudoBoardPlayer[];
  // Token indexes (0..3) the viewer may move right now. Only for movableColor.
  movable?: number[];
  movableColor?: Color | null;
  // Dice value of the pending move. Used to show where a movable token would land.
  dice?: number | null;
  onPickToken?: (token: number) => void;
  // Colour whose turn it is. Its tokens get a soft ring.
  activeColor?: Color | null;
  // Short flashes for captures and home entries. Each id plays once.
  bursts?: Burst[];
};

const TOKEN_RADIUS = 0.36;
const COLORS: Color[] = ['red', 'green', 'yellow', 'blue'];

// Star points around a centre. Outer radius 0.36 fits inside one cell.
function starPoints(cx: number, cy: number, outer = 0.36, inner = 0.155): string {
  const points: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    points.push(`${(cx + r * Math.cos(angle)).toFixed(3)},${(cy + r * Math.sin(angle)).toFixed(3)}`);
  }
  return points.join(' ');
}

// Tokens that share one cell are fanned out so each stays visible.
function stackOffset(index: number, count: number): Point {
  if (count <= 1) return { x: 0, y: 0 };
  const angle = (index / count) * Math.PI * 2 + Math.PI / 4;
  return { x: Math.cos(angle) * 0.2, y: Math.sin(angle) * 0.2 };
}

function cellRect(p: Point) {
  return { x: p.x - 0.5, y: p.y - 0.5, width: 1, height: 1 };
}

function landingProgress(progress: number, dice: number): number {
  return progress === -1 ? 0 : progress + dice;
}

export function LudoBoard({
  players,
  movable = [],
  movableColor = null,
  dice = null,
  onPickToken,
  activeColor = null,
  bursts = [],
}: Props) {
  const startSquares = new Map<number, Color>(COLORS.map((color) => [START_SQUARE[color], color]));
  const stars = new Set<number>(STAR_SQUARES);

  // Work out every token's drawn point, grouping tokens that share a cell.
  const drawn: Array<{ color: Color; token: number; progress: number; base: Point; count: number; index: number }> = [];
  for (const player of players) {
    const groups = new Map<string, number>();
    for (const progress of player.tokens) {
      if (progress >= 0 && progress < FINISH) {
        const p = tokenPoint(player.color, progress);
        const key = `${p.x},${p.y}`;
        groups.set(key, (groups.get(key) ?? 0) + 1);
      }
    }
    const seen = new Map<string, number>();
    player.tokens.forEach((progress, token) => {
      const p = tokenPoint(player.color, progress, token);
      const key = `${p.x},${p.y}`;
      const onBoard = progress >= 0 && progress < FINISH;
      const count = onBoard ? (groups.get(key) ?? 1) : 1;
      const index = onBoard ? (seen.get(key) ?? 0) : 0;
      if (onBoard) seen.set(key, index + 1);
      drawn.push({ color: player.color, token, progress, base: p, count, index });
    });
  }

  return (
    <svg viewBox="0 0 15 15" role="img" aria-label="Ludo board" className="ludo-board-svg block h-auto w-full select-none">
      <defs>
        {COLORS.map((color) => (
          <radialGradient key={color} id={`ludo-tok-${color}`} cx="0.36" cy="0.3" r="0.8">
            <stop offset="0" stopColor={LIGHT[color]} />
            <stop offset="0.5" stopColor={LUDO_COLOR_HEX[color]} />
            <stop offset="1" stopColor={DARK[color]} />
          </radialGradient>
        ))}
      </defs>

      {/* Board body and border */}
      <rect x="0" y="0" width="15" height="15" rx="0.35" fill="#fffaf0" stroke="#0f2d66" strokeWidth="0.12" />

      {/* Cross arms */}
      <rect x="0" y="6" width="6" height="3" fill={ARM_TINT.red} />
      <rect x="6" y="0" width="3" height="6" fill={ARM_TINT.green} />
      <rect x="9" y="6" width="6" height="3" fill={ARM_TINT.yellow} />
      <rect x="6" y="9" width="3" height="6" fill={ARM_TINT.blue} />

      {/* Yards: red's layout turned for each colour */}
      {COLORS.map((color) => (
        <g key={`yard-${color}`} transform={`rotate(${TURNS[color] * 90} 7.5 7.5)`}>
          <rect x="0" y="0" width="6" height="6" fill={LUDO_COLOR_HEX[color]} />
          <rect x="0.45" y="0.45" width="5.1" height="5.1" rx="0.6" fill="#ffffff" />
          {[
            [1.5, 1.5],
            [4.5, 1.5],
            [1.5, 4.5],
            [4.5, 4.5],
          ].map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="0.52" fill={LIGHT[color]} opacity="0.45" stroke={DARK[color]} strokeWidth="0.03" />
          ))}
        </g>
      ))}

      {/* Outer track */}
      {TRACK_POINTS.map((p, square) => {
        const rect = cellRect(p);
        const owner = startSquares.get(square);
        const fill = owner ? LUDO_COLOR_HEX[owner] : '#ffffff';
        return (
          <g key={`track-${square}`}>
            <rect {...rect} fill={fill} stroke={owner ? '#ffffff' : '#cbd5e1'} strokeWidth="0.035" />
            {stars.has(square) ? (
              <polygon points={starPoints(p.x, p.y)} fill="#f5b700" stroke="#b45309" strokeWidth="0.025" strokeLinejoin="round" />
            ) : null}
          </g>
        );
      })}

      {/* Home lanes */}
      {COLORS.map((color) =>
        homeLaneCells(color).map((p, i) => (
          <rect key={`home-${color}-${i}`} {...cellRect(p)} fill={LUDO_COLOR_HEX[color]} stroke="#ffffff" strokeWidth="0.035" />
        )),
      )}

      {/* Centre: one triangle per colour, on the side its home lane enters from */}
      <polygon points="6,6 6,9 7.5,7.5" fill={LUDO_COLOR_HEX.red} />
      <polygon points="6,6 9,6 7.5,7.5" fill={LUDO_COLOR_HEX.green} />
      <polygon points="9,6 9,9 7.5,7.5" fill={LUDO_COLOR_HEX.yellow} />
      <polygon points="6,9 9,9 7.5,7.5" fill={LUDO_COLOR_HEX.blue} />
      <circle cx="7.5" cy="7.5" r="0.2" fill="#ffffff" stroke="#0f2d66" strokeWidth="0.04" />

      {/* Where movable tokens would land */}
      {movableColor && dice !== null
        ? drawn
            .filter(({ color, token }) => color === movableColor && movable.includes(token))
            .map(({ color, token, progress }) => {
              const target = tokenPoint(color, landingProgress(progress, dice));
              return (
                <circle
                  key={`dest-${color}-${token}`}
                  cx={target.x}
                  cy={target.y}
                  r="0.16"
                  fill="none"
                  stroke="#111827"
                  strokeWidth="0.06"
                  strokeDasharray="0.08 0.06"
                  opacity="0.85"
                />
              );
            })
        : null}

      {/* Tokens */}
      {/* Movable tokens are drawn last, so a stacked token cannot cover the one the player can move. */}
      {[...drawn]
        .sort((a, b) => Number(movableColor === a.color && movable.includes(a.token)) - Number(movableColor === b.color && movable.includes(b.token)))
        .map(({ color, token, progress, base, count, index }) => {
        const offset = stackOffset(index, count);
        // The token group moves to its square with a CSS transition, so every step glides. Inside the
        // group the token is drawn at the origin.
        const ax = base.x + offset.x;
        const ay = base.y + offset.y;
        const cx = 0;
        const cy = 0;
        const badgeX = base.x - ax + 0.32;
        const badgeY = base.y - ay - 0.32;
        const isMovable = movableColor === color && movable.includes(token);
        const isActive = activeColor === color;
        const dimmed = movableColor === color && !isMovable;
        return (
          <g
            key={`token-${color}-${token}`}
            className="ludo-token"
            role={isMovable ? 'button' : undefined}
            tabIndex={isMovable ? 0 : undefined}
            aria-label={isMovable ? `Move ${color} token ${token + 1}` : undefined}
            onClick={isMovable && onPickToken ? () => onPickToken(token) : undefined}
            onKeyDown={
              isMovable && onPickToken
                ? (event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      onPickToken(token);
                    }
                  }
                : undefined
            }
            style={{
              cursor: isMovable ? 'pointer' : 'default',
              opacity: dimmed ? 0.4 : 1,
              transform: `translate(${ax}px, ${ay}px)`,
              // Yard legs cover about five squares in one step, so they glide for longer.
              transitionDuration: progress <= 0 ? '260ms' : '130ms',
            }}
          >
            {isMovable ? (
              <circle cx={cx} cy={cy} r={TOKEN_RADIUS + 0.12} fill="none" stroke="#111827" strokeWidth="0.07" strokeDasharray="0.12 0.08">
                <animate attributeName="r" values={`${TOKEN_RADIUS + 0.12};${TOKEN_RADIUS + 0.24};${TOKEN_RADIUS + 0.12}`} dur="1.2s" repeatCount="indefinite" />
              </circle>
            ) : null}
            {isActive && !isMovable ? (
              <circle cx={cx} cy={cy} r={TOKEN_RADIUS + 0.07} fill="none" stroke={LIGHT[color]} strokeWidth="0.06" opacity="0.9" />
            ) : null}
            {/* Ground shadow, then the lit token body */}
            <ellipse cx={cx + 0.03} cy={cy + 0.2} rx={TOKEN_RADIUS * 0.9} ry={TOKEN_RADIUS * 0.38} fill="#0b1b3a" opacity="0.35" />
            <circle cx={cx} cy={cy} r={TOKEN_RADIUS} fill={`url(#ludo-tok-${color})`} stroke="#ffffff" strokeWidth="0.06" />
            <ellipse cx={cx - 0.12} cy={cy - 0.14} rx="0.12" ry="0.07" fill="#ffffff" opacity="0.6" />
            <text x={cx} y={cy + 0.09} fontSize="0.27" textAnchor="middle" fill="#ffffff" fontWeight="800" stroke={DARK[color]} strokeWidth="0.03" paintOrder="stroke">
              {token + 1}
            </text>
            {count > 1 && index === 0 ? (
              <g>
                <circle cx={badgeX} cy={badgeY} r="0.19" fill="#0f172a" stroke="#ffffff" strokeWidth="0.03" />
                <text x={badgeX} y={badgeY + 0.08} fontSize="0.24" textAnchor="middle" fill="#ffffff" fontWeight="800">
                  {count}
                </text>
              </g>
            ) : null}
          </g>
        );
      })}

      {/* One-off flashes: capture where the mover landed, home at the centre */}
      {bursts.map((burst) => (
        <circle
          key={`burst-${burst.id}`}
          className={burst.kind === 'capture' ? 'ludo-burst ludo-burst-capture' : 'ludo-burst ludo-burst-home'}
          cx={burst.x}
          cy={burst.y}
          r="0.4"
          fill="none"
          stroke={burst.kind === 'capture' ? '#fb923c' : '#fde047'}
          strokeWidth="0.1"
        />
      ))}
    </svg>
  );
}
