import { useContext } from 'react';
import { RoomLobbyContext, type RoomLobbyContextValue } from './RoomLobbyContext';

export function useRoomLobby(): RoomLobbyContextValue {
  const context = useContext(RoomLobbyContext);
  if (!context) {
    throw new Error('useRoomLobby must be used inside RoomLobbyProvider.');
  }
  return context;
}
