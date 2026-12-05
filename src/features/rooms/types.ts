// Games that can be played in a room. Must match the games table in the database.
export type GameId =
  | 'tic-tac-toe'
  | 'connect-four'
  | 'memory-match'
  | 'dots-and-boxes'
  | 'stone-paper-scissors'
  | 'ludo';

export type RoomStatus =
  | 'CREATED'
  | 'WAITING'
  | 'READY'
  | 'PLAYING'
  | 'COMPLETED'
  | 'EXPIRED';

export type RoomMemberRole = 'host' | 'player';
export type RoomConnectionStatus = 'online' | 'offline';

export type Room = {
  id: string;
  code: string;
  gameId: GameId;
  hostId: string;
  status: RoomStatus;
  capacity: number;
  currentMatchId: string | null;
  createdAt: string;
  lastActivityAt: string;
};

export type RoomMember = {
  roomId: string;
  playerId: string;
  displayName: string;
  role: RoomMemberRole;
  connectionStatus: RoomConnectionStatus;
  joinedAt: string;
  lastSeenAt: string;
};

export type RoomResponse = {
  ok: true;
  room: Room | null;
  alreadyInRoom?: boolean;
  alreadyJoined?: boolean;
};

export type RoomErrorCode =
  | 'NOT_AUTHENTICATED'
  | 'TEMPORARY_PLAYER_REQUIRED'
  | 'INVALID_REQUEST'
  | 'INVALID_ACTION'
  | 'INVALID_GAME'
  | 'INVALID_CODE'
  | 'INVALID_ROOM'
  | 'PLAYER_NOT_FOUND'
  | 'ALREADY_IN_ANOTHER_ROOM'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_EXPIRED'
  | 'ROOM_FULL'
  | 'GAME_IN_PROGRESS'
  | 'ROOM_UNAVAILABLE'
  | 'ROOM_NOT_READY'
  | 'GAME_ALREADY_STARTED'
  | 'HOST_ONLY'
  | 'NOT_A_MEMBER'
  | 'ROOM_OPERATION_FAILED'
  | 'SERVER_NOT_CONFIGURED'
  | 'NETWORK_ERROR'
  | 'UNKNOWN_ERROR';

export class RoomOperationError extends Error {
  readonly code: RoomErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(
    code: RoomErrorCode,
    message: string,
    status: number,
    details?: unknown,
  ) {
    super(message);
    this.name = 'RoomOperationError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export type RoomOperationInput =
  | { action: 'create'; gameId?: GameId }
  | { action: 'join'; code: string }
  | { action: 'leave'; roomId: string }
  | { action: 'start'; roomId: string }
  | { action: 'heartbeat'; roomId: string }
  | { action: 'ludo-create' }
  | { action: 'ludo-start'; roomId: string; fillBots: boolean }
  | { action: 'ludo-takeover'; roomId: string; color: 'red' | 'green' | 'yellow' | 'blue' };
