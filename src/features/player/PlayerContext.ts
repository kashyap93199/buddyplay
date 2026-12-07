import { createContext } from 'react';
import type { Player } from './types';
import type { SignUpInput } from './playerService';

export type PlayerContextValue = {
  player: Player | null;
  isLoading: boolean;
  error: string | null;
  signUp: (input: SignUpInput) => Promise<Player>;
  logIn: (username: string, password: string) => Promise<Player>;
  logOut: () => Promise<void>;
  updateDisplayName: (displayName: string) => Promise<Player>;
  changeAvatar: (file: File) => Promise<Player>;
  setReadReceipts: (enabled: boolean) => Promise<void>;
  clearError: () => void;
};

export const PlayerContext = createContext<PlayerContextValue | null>(null);
