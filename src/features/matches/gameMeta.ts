// Per-game labels and theme. The accent drives the victory card and the board
// colours. Keep titles in step with the games table in the database.
import type { GameId } from '../rooms/types';

// The accents used by the games. Each one has a victory card style.
export type GameAccent = 'violet' | 'teal' | 'orange' | 'rose';

export type GameMeta = {
  id: GameId;
  title: string;
  accent: GameAccent;
  // Short line for headers and room screens.
  tagline: string;
};

export const GAME_META: Record<GameId, GameMeta> = {
  'tic-tac-toe': {
    id: 'tic-tac-toe',
    title: 'Tic-Tac-Toe',
    accent: 'violet',
    tagline: 'Classic 3×3. Quick, friendly rounds.',
  },
  'connect-four': {
    id: 'connect-four',
    title: 'Connect Four',
    accent: 'rose',
    tagline: 'Line up four. Read your rival.',
  },
  'memory-match': {
    id: 'memory-match',
    title: 'Memory Match',
    accent: 'violet',
    tagline: 'Find the pairs before your buddy does.',
  },
  'dots-and-boxes': {
    id: 'dots-and-boxes',
    title: 'Dots & Boxes',
    accent: 'teal',
    tagline: 'Draw lines. Close boxes. Keep the turn.',
  },
  'stone-paper-scissors': {
    id: 'stone-paper-scissors',
    title: 'Stone Paper Scissors',
    accent: 'orange',
    tagline: 'Best of five. First to three round wins.',
  },
  'ludo': {
    id: 'ludo',
    title: 'Ludo',
    accent: 'teal',
    tagline: 'Race four tokens home. Up to four players.',
  },
};

export function gameTitle(gameId: GameId): string {
  return GAME_META[gameId].title;
}
