import type { KeyboardEvent } from 'react';

// 5x5 dots, 4x4 boxes, 40 lines. Numbering matches the engine and public.dots_move:
// horizontal line = row * 4 + col (row 0-4, col 0-3)
// vertical line   = 20 + row * 5 + col (row 0-3, col 0-4)
const DOT_GAP = 64;
const PAD = 26;
const SIZE = PAD * 2 + DOT_GAP * 4;

type Seat = 'P1' | 'P2';

type DotsBoardProps = {
  lines: readonly boolean[];
  owners: readonly (Seat | null)[];
  // The line the viewer just drew, to highlight it. Optional.
  lastLine?: number | null;
  disabled: boolean;
  onLine: (line: number) => void;
};

type LineGeom = { line: number; x1: number; y1: number; x2: number; y2: number };

function lineGeometry(): LineGeom[] {
  const geometry: LineGeom[] = [];
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      geometry.push({
        line: row * 4 + col,
        x1: PAD + col * DOT_GAP,
        y1: PAD + row * DOT_GAP,
        x2: PAD + (col + 1) * DOT_GAP,
        y2: PAD + row * DOT_GAP,
      });
    }
  }
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      geometry.push({
        line: 20 + row * 5 + col,
        x1: PAD + col * DOT_GAP,
        y1: PAD + row * DOT_GAP,
        x2: PAD + col * DOT_GAP,
        y2: PAD + (row + 1) * DOT_GAP,
      });
    }
  }
  return geometry;
}

const GEOMETRY = lineGeometry();

const OWNER_FILL: Record<Seat, string> = {
  P1: 'rgb(45 91 232 / 0.2)',
  P2: 'rgb(255 120 72 / 0.24)',
};

// The board renders its own play stage, shared by Solo and Multiplayer.
export function DotsBoard({ lines, owners, lastLine = null, disabled, onLine }: DotsBoardProps) {
  function handleKey(event: KeyboardEvent<SVGGElement>, line: number) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!disabled && !lines[line]) onLine(line);
    }
  }

  const boxes = Array.from({ length: 16 }, (_, box) => {
    const row = Math.floor(box / 4);
    const col = box % 4;
    return { box, x: PAD + col * DOT_GAP, y: PAD + row * DOT_GAP, owner: owners[box] };
  });

  return (
    <div className="pd-stage pd-stage--dots">
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="pd-dots-svg"
        role="group"
        aria-label="Dots and boxes board"
      >
        {boxes.map(({ box, x, y, owner }) =>
          owner ? (
            <g key={`box-${box}`} className="pd-box">
              <rect x={x + 4} y={y + 4} width={DOT_GAP - 8} height={DOT_GAP - 8} rx={10} fill={OWNER_FILL[owner]} />
              <text
                x={x + DOT_GAP / 2}
                y={y + DOT_GAP / 2 + 7}
                textAnchor="middle"
                className="pd-owner"
              >
                {owner === 'P1' ? '1' : '2'}
              </text>
            </g>
          ) : null,
        )}

        {GEOMETRY.map(({ line, x1, y1, x2, y2 }) => {
          const drawn = lines[line];
          const isLast = lastLine === line;
          const canDraw = !disabled && !drawn;
          return (
            <g
              key={`line-${line}`}
              role={canDraw ? 'button' : undefined}
              tabIndex={canDraw ? 0 : -1}
              aria-label={drawn ? `Line ${line + 1}, drawn` : `Line ${line + 1}`}
              aria-disabled={!canDraw}
              className={canDraw ? 'pd-hit' : ''}
              onClick={() => {
                if (canDraw) onLine(line);
              }}
              onKeyDown={(event) => handleKey(event, line)}
            >
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={22} strokeLinecap="round" />
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                strokeLinecap="round"
                className={
                  drawn
                    ? isLast
                      ? 'pd-line-last'
                      : 'pd-line-drawn'
                    : 'pd-line-open'
                }
              />
            </g>
          );
        })}

        {Array.from({ length: 25 }, (_, index) => {
          const row = Math.floor(index / 5);
          const col = index % 5;
          return (
            <circle
              key={`dot-${index}`}
              cx={PAD + col * DOT_GAP}
              cy={PAD + row * DOT_GAP}
              r={6}
              className="pd-dot"
            />
          );
        })}
      </svg>
    </div>
  );
}
