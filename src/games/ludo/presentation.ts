// Pure presentation helpers for the Ludo table. No React, no network.
import { FINISH, type Color, type LudoEvents } from './engine.ts';

export type Point = { x: number; y: number };
export type BurstKind = 'capture' | 'home';
export type Burst = { id: number; kind: BurstKind; color: Color; x: number; y: number };

export const SEAT_NAME: Record<Color, string> = { red: 'Red', green: 'Green', yellow: 'Yellow', blue: 'Blue' };
export const FINISH_PROGRESS = FINISH;
export const TOKENS_PER_SEAT = 4;

// Tokens that reached the centre.
export function homeCount(tokens: readonly number[]): number {
  return tokens.filter((progress) => progress === FINISH_PROGRESS).length;
}

// Panel title. Bots are named by colour only. Never invent a person's name.
export function seatTitle(input: {
  kind: 'HUMAN' | 'BOT';
  isViewer: boolean;
  displayName: string | null;
  color: Color;
}): string {
  if (input.kind === 'BOT') return `${SEAT_NAME[input.color]} bot`;
  if (input.isViewer) return 'You';
  const name = input.displayName?.trim();
  return name ? name : 'Player';
}

// Avatar letter. Bots get no letter (they show a bot mark), so no fake photo or name is shown.
export function avatarLetter(title: string, isBot: boolean): string {
  if (isBot) return '';
  const first = title.trim().charAt(0);
  return first ? first.toUpperCase() : '?';
}

// Bursts for one action: a capture flash where the mover landed, and a home flash at the centre.
// pointOf maps (colour, progress) to a board point; it is passed in so this file stays import-free.
export function burstsFor(
  before: readonly number[],
  after: readonly number[],
  events: LudoEvents,
  mover: Color,
  pointOf: (color: Color, progress: number) => Point,
  startId: number,
): Burst[] {
  const moved = after.findIndex((progress, index) => progress !== before[index]);
  if (moved < 0) return [];
  const landing = pointOf(mover, after[moved]);
  const out: Burst[] = [];
  let id = startId;
  if (events.captured.length > 0) {
    out.push({ id: id++, kind: 'capture', color: mover, x: landing.x, y: landing.y });
  }
  if (events.enteredHome) {
    out.push({ id: id++, kind: 'home', color: mover, x: landing.x, y: landing.y });
  }
  return out;
}
