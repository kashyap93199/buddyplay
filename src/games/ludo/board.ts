// Pure board geometry for Ludo. No React, no Supabase.
//
// Coordinates: a 15 x 15 grid. A cell (x, y) has its centre at (x + 0.5, y + 0.5).
// The track is one 52-square loop in absolute order (the same order as engine.ts).
// Each colour's arm is the board rotated by a quarter turn, so colour turns are
// rotations of the red layout. In SVG, rotate(90 7.5 7.5) is the same rotation.
import type { Color } from './engine';

export type Point = { x: number; y: number };

export const GRID = 15;
export const CENTRE: Point = { x: 7.5, y: 7.5 };
export const LOOP_SIZE = 52;
export const LAST_LOOP_PROGRESS = 50;
export const FINISH = 56;
export const BASE = -1;

// Quarter turns from red's layout. Turn order is red -> green -> yellow -> blue.
export const TURNS: Record<Color, number> = { red: 0, green: 1, yellow: 2, blue: 3 };
// Absolute loop index of each colour's start square.
export const START_SQUARE: Record<Color, number> = { red: 0, green: 13, yellow: 26, blue: 39 };
// Start squares and star squares. Tokens here cannot be captured.
export const SAFE_SQUARES: readonly number[] = [0, 8, 13, 21, 26, 34, 39, 47];

// The 52 track cells in absolute order, as [x, y]. Red's start is index 0.
const TRACK_CELLS: ReadonlyArray<readonly [number, number]> = [
  [6, 0], [7, 0], [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6], [14, 7], [14, 8],
  [13, 8], [12, 8], [11, 8], [10, 8], [9, 8], [8, 9], [8, 10], [8, 11],
  [8, 12], [8, 13], [8, 14], [7, 14], [6, 14], [6, 13], [6, 12], [6, 11],
  [6, 10], [6, 9], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  [0, 7], [0, 6], [1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 5],
  [6, 4], [6, 3], [6, 2], [6, 1],
];

// Red's home lane runs from the square before red's start into the centre.
// Progress 51..55 are the five home squares; 56 is the centre.
// Red's base yard is the top-left 6 x 6 corner, four slots.
const RED_BASE_SLOTS: readonly Point[] = [
  { x: 1.5, y: 1.5 },
  { x: 4.5, y: 1.5 },
  { x: 1.5, y: 4.5 },
  { x: 4.5, y: 4.5 },
];

export function cellCentre(x: number, y: number): Point {
  return { x: x + 0.5, y: y + 0.5 };
}

export function rotatePoint(point: Point, turns: number): Point {
  let p = point;
  for (let i = 0; i < ((turns % 4) + 4) % 4; i++) {
    // Quarter turn clockwise on screen (y grows downward).
    p = { x: GRID - p.y, y: p.x };
  }
  return p;
}

export const TRACK_POINTS: readonly Point[] = TRACK_CELLS.map(([x, y]) => cellCentre(x, y));

export function trackPoint(square: number): Point {
  const index = ((square % LOOP_SIZE) + LOOP_SIZE) % LOOP_SIZE;
  return TRACK_POINTS[index];
}

// Where a token is drawn. slot picks the base slot (0..3) or the stacking slot for the centre.
export function tokenPoint(color: Color, progress: number, slot = 0): Point {
  if (progress === BASE) {
    return rotatePoint(RED_BASE_SLOTS[slot % 4], TURNS[color]);
  }
  if (progress >= 0 && progress <= LAST_LOOP_PROGRESS) {
    return trackPoint(START_SQUARE[color] + progress);
  }
  if (progress > LAST_LOOP_PROGRESS && progress < FINISH) {
    // Home lane: red layout is x = 7.5, y = progress - 48.5.
    return rotatePoint({ x: 7.5, y: progress - 48.5 }, TURNS[color]);
  }
  return CENTRE;
}

// Home lane squares (progress 51..55) for a colour, for drawing.
export function homeLaneCells(color: Color): Point[] {
  const out: Point[] = [];
  for (let progress = LAST_LOOP_PROGRESS + 1; progress < FINISH; progress++) {
    out.push(tokenPoint(color, progress));
  }
  return out;
}

// Red's yard as a rectangle in red's layout: x, y, width, height.
export const RED_YARD = { x: 0, y: 0, width: 6, height: 6 } as const;
export const RED_ARM = { x: 6, y: 0, width: 3, height: 6 } as const;
