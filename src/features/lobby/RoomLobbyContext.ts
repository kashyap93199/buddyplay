import { createContext } from 'react';
import type { Room, RoomMember } from '../rooms/types';

export type RoomConnectionState =
  | 'connecting'
  | 'live'
  | 'reconnecting'
  | 'error';

export type RoomLobbyContextValue = {
  room: Room | null;
  members: RoomMember[];
  host: RoomMember | null;
  onlinePlayerIds: Set<string>;
  isLoading: boolean;
  isStarting: boolean;
  isLeaving: boolean;
  connectionState: RoomConnectionState;
  error: string | null;
  refresh: () => Promise<Room | null>;
  startGame: () => Promise<void>;
  leaveCurrentRoom: () => Promise<boolean>;
};

export const RoomLobbyContext = createContext<RoomLobbyContextValue | null>(
  null,
);
