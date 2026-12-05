// Ludo board geometry. Pure: no React, no Supabase.
//
// THE single source for board coordinates. Rules (start offsets, safe indexes) live in
// engine.ts and are imported here, so the drawn board and the capture rules can't drift apart.
//
// Coordinates: a 15 x 15 grid, cell (col, row) with row 0 at the top. Points are cell centres,
// (col + 0.5, row + 0.5). Every constant below uses this same system.
//
// Layout (standard board, clockwise on screen):
//   Red yard top-left, Green top-right, Yellow bottom-right, Blue bottom-left.
//   Red's arm is the LEFT arm, and red enters its home lane from the left.
//   Green's arm is the TOP arm, Yellow's is the RIGHT arm, Blue's is the BOTTOM arm.
//   Each colour's layout is red's, turned a quarter at a time. That is one rotation, not four designs.
import {
  FINISH,
  LAST_LOOP_PROGRESS,
  START_OFFSET,
  SAFE_LOOP_INDEXES,
  type Color,
} from './engine.ts';

export type Point = { x: number; y: number };

export const GRID = 15;
export const CENTRE: Point = { x: 7.5, y: 7.5 };
export const LOOP_SIZE = 52;
export { FINISH, LAST_LOOP_PROGRESS };
export const BASE = -1;

// Quarter turns from red's layout. Turn order is red -> green -> yellow -> blue (clockwise).
export const TURNS: Record<Color, number> = { red: 0, green: 1, yellow: 2, blue: 3 };

// Absolute loop index of each colour's start square (from engine.ts).
export const START_SQUARE: Record<Color, number> = START_OFFSET;

// Safe squares by loop index: the four starts and the four stars. From engine.ts.
export const SAFE_SQUARES: readonly number[] = SAFE_LOOP_INDEXES;

// Star squares: safe squares that are not a start. Drawn as stars.
export const STAR_SQUARES: readonly number[] = SAFE_SQUARES.filter(
  (square) => !Object.values(START_SQUARE).includes(square),
);

// The 52 common-track cells in clockwise order, as [col, row]. Index 0 is red's start, (1, 6).
// Red's track runs right along the top edge of the left arm, up the top arm's left column,
// across the top, down the top arm's right column, and so on.
export const TRACK_CELLS: ReadonlyArray<readonly [number, number]> = [
  [1, 6], [2, 6], [3, 6], [4, 6], [5, 6],
  [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
  [7, 0], [8, 0],
  [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
  [14, 7], [14, 8],
  [13, 8], [12, 8], [11, 8], [10, 8], [9, 8],
  [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
  [7, 14], [6, 14],
  [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
  [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  [0, 7], [0, 6],
];

export function cellCentre(col: number, row: number): Point {
  return { x: col + 0.5, y: row + 0.5 };
}

export function rotatePoint(point: Point, turns: number): Point {
  let p = point;
  for (let i = 0; i < ((turns % 4) + 4) % 4; i++) {
    // Quarter turn clockwise on screen (y grows downward).
    p = { x: GRID - p.y, y: p.x };
  }
  return p;
}

// TRACK_PATH: the 52 track cell centres in clockwise order. Each colour uses 51 of them (see PLAYER_PATHS).
export const TRACK_PATH: readonly Point[] = TRACK_CELLS.map(([col, row]) => cellCentre(col, row));
export const TRACK_POINTS = TRACK_PATH;

export function trackPoint(square: number): Point {
  const index = ((square % LOOP_SIZE) + LOOP_SIZE) % LOOP_SIZE;
  return TRACK_PATH[index];
}

// PLAYER_STARTS: each colour's start cell on the common track.
export const PLAYER_STARTS: Record<Color, Point> = {
  red: trackPoint(START_SQUARE.red),
  green: trackPoint(START_SQUARE.green),
  yellow: trackPoint(START_SQUARE.yellow),
  blue: trackPoint(START_SQUARE.blue),
};

// PLAYER_PATHS: each colour's outer route, in its own order from its start. Progress 0..50 (51 cells).
// The square just before a colour's start is not on that colour's route. It turns into the home lane
// after progress 50.
const ROUTE_LENGTH = LAST_LOOP_PROGRESS + 1;
const routeFor = (color: Color): Point[] =>
  Array.from({ length: ROUTE_LENGTH }, (_, i) => trackPoint(START_SQUARE[color] + i));
export const PLAYER_PATHS: Record<Color, readonly Point[]> = {
  red: routeFor('red'),
  green: routeFor('green'),
  yellow: routeFor('yellow'),
  blue: routeFor('blue'),
};

// Red's home lane runs across the left arm's centre row, toward the centre: (1..5, 7).
// Progress 51..55 are the five lane cells. Progress 56 is the centre (the finish).
const RED_LANE: readonly Point[] = [1, 2, 3, 4, 5].map((col) => cellCentre(col, 7));

// HOME_LANES: six entries per colour: five lane cells (progress 51..55), then the finish (56). The finish is shared.
export const HOME_LANES: Record<Color, readonly Point[]> = {
  red: [...RED_LANE, CENTRE],
  green: [...RED_LANE, CENTRE].map((p) => rotatePoint(p, TURNS.green)),
  yellow: [...RED_LANE, CENTRE].map((p) => rotatePoint(p, TURNS.yellow)),
  blue: [...RED_LANE, CENTRE].map((p) => rotatePoint(p, TURNS.blue)),
};

// SAFE_CELLS: the eight protected cells as board points, in the same order as SAFE_SQUARES.
export const SAFE_CELLS: readonly Point[] = SAFE_SQUARES.map((square) => trackPoint(square));

// Where a token is drawn. slot picks the base slot (0..3) or the stacking slot for the centre.
// Red's base yard is the top-left 6 x 6 corner, four slots.
const RED_BASE_SLOTS: readonly Point[] = [
  { x: 1.5, y: 1.5 },
  { x: 4.5, y: 1.5 },
  { x: 1.5, y: 4.5 },
  { x: 4.5, y: 4.5 },
];

export function tokenPoint(color: Color, progress: number, slot = 0): Point {
  if (progress === BASE) {
    return rotatePoint(RED_BASE_SLOTS[slot % 4], TURNS[color]);
  }
  if (progress >= 0 && progress <= LAST_LOOP_PROGRESS) {
    return trackPoint(START_SQUARE[color] + progress);
  }
  if (progress > LAST_LOOP_PROGRESS && progress < FINISH) {
    return HOME_LANES[color][progress - LAST_LOOP_PROGRESS - 1];
  }
  return CENTRE;
}

// Home lane squares (progress 51..55) for a colour, for drawing.
export function homeLaneCells(color: Color): Point[] {
  return HOME_LANES[color].slice(0, 5).map((p) => ({ ...p }));
}

// Red's yard and arm as rectangles in red's layout: x, y, width, height (in cells).
export const RED_YARD = { x: 0, y: 0, width: 6, height: 6 } as const;
export const RED_ARM = { x: 0, y: 6, width: 6, height: 3 } as const;
