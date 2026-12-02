import { createContext } from 'react';
import type { Player } from './types';

export type PlayerContextValue = {
  player: Player | null;
  isLoading: boolean;
  error: string | null;
  saveDisplayName: (displayName: string) => Promise<Player>;
  retryRestoringPlayer: () => void;
  clearError: () => void;
};

export const PlayerContext = createContext<PlayerContextValue | null>(null);
