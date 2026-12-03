import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { usePlayer } from '../player/usePlayer';
import {
  heartbeatRoom,
  leaveRoom,
  loadRoom,
  loadRoomMembers,
  RoomOperationError,
  startRoom,
  type Room,
  type RoomMember,
} from '../rooms/index';
import { getSupabaseClient } from '../../services/supabase/client';
import { mergeLoadedRoom, sameRoomId } from '../rooms/roomRealtime';
import { RoomLobbyContext, type RoomLobbyContextValue } from './RoomLobbyContext';

type RoomLobbyProviderProps = {
  children: ReactNode;
  roomId: string;
};

const expiredRoomMessage =
  'This room has expired. Create a new room to keep playing.';

type PresencePayload = {
  playerId?: string;
  displayName?: string;
  onlineAt?: string;
};

type PresenceState = Record<string, PresencePayload[]>;

const heartbeatIntervalMs = 15_000;

function fallbackMember(
  playerId: string,
  displayName: string,
  role: 'host' | 'player',
  connectionStatus: 'online' | 'offline',
  lastSeenAt: string,
): RoomMember {
  return {
    roomId: '',
    playerId,
    displayName,
    role,
    connectionStatus,
    joinedAt: lastSeenAt,
    lastSeenAt,
  };
}

export function RoomLobbyProvider({
  children,
  roomId,
}: RoomLobbyProviderProps) {
  const { player } = usePlayer();
  const [room, setRoom] = useState<Room | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [onlinePlayerIds, setOnlinePlayerIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isStarting, setIsStarting] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [connectionState, setConnectionState] = useState<
    'connecting' | 'live' | 'reconnecting' | 'error'
  >('connecting');
  const [error, setError] = useState<string | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [loadedRoom, loadedMembers] = await Promise.all([
        loadRoom(roomId),
        loadRoomMembers(roomId),
      ]);

      setRoom((current) => mergeLoadedRoom(current, loadedRoom));
      setMembers(loadedMembers);
      setError(null);
      return loadedRoom;
    } catch (cause) {
      const message =
        cause instanceof RoomOperationError
          ? cause.message
          : 'We could not load this room. Please try again.';
      setError(message);
      return null;
    }
  }, [roomId]);

  useEffect(() => {
    let active = true;

    void refresh().finally(() => {
      if (active) setIsLoading(false);
    });

    return () => {
      active = false;
    };
  }, [refresh]);

  useEffect(() => {
    if (!player) return;

    const supabase = getSupabaseClient();
    let active = true;
    let syncTimer: number | undefined;

    const channel = supabase.channel(`room:${roomId}`, {
      config: {
        private: true,
        presence: { key: player.id },
      },
    });

    const scheduleRefresh = () => {
      window.clearTimeout(syncTimer);
      syncTimer = window.setTimeout(() => {
        if (active) void refresh();
      }, 120);
    };

    const syncPresence = () => {
      if (!active) return;

      const state = channel.presenceState<PresencePayload>() as PresenceState;
      const ids = new Set(
        Object.values(state)
          .flat()
          .map((entry) => entry.playerId)
          .filter((id): id is string => Boolean(id)),
      );
      setOnlinePlayerIds(ids);
    };

    channel
      .on('broadcast', { event: 'room_event' }, ({ payload }) => {
        // Any room_event for this room (player_joined, game_started,
        // room_expired, player_left) means the lobby state may have changed.
        // Reload the authoritative room state instead of applying the payload.
        // The parser returns null for player_joined and game_started, so it
        // cannot be used as the gate here.
        const eventRoomId =
          payload && typeof payload === 'object'
            ? (payload as { roomId?: unknown }).roomId
            : undefined;
        if (sameRoomId(eventRoomId, roomId)) scheduleRefresh();
      })
      .on('presence', { event: 'sync' }, syncPresence)
      // A new player tracks presence after joining. Refreshing here is a second
      // path to the member list, so the lobby does not depend only on the DB
      // broadcast. scheduleRefresh coalesces the calls.
      .on('presence', { event: 'join' }, () => {
        syncPresence();
        scheduleRefresh();
      })
      .on('presence', { event: 'leave' }, syncPresence);

    channelRef.current = channel;

    channel.subscribe((status) => {
      if (!active) return;

      if (status === 'SUBSCRIBED') {
        setConnectionState('live');
        void channel.track({
          playerId: player.id,
          displayName: player.displayName,
          onlineAt: new Date().toISOString(),
        });
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        setConnectionState('error');
      } else if (status === 'CLOSED') {
        setConnectionState('reconnecting');
      }
    });

    let heartbeatTimer: number | undefined;
    const stopHeartbeat = () => {
      window.clearInterval(heartbeatTimer);
      heartbeatTimer = undefined;
    };

    const heartbeat = () => {
      heartbeatRoom(roomId)
        .then((response) => {
          if (!active || !response.room) return;
          setRoom((current) => mergeLoadedRoom(current, response.room));
          if (response.room.status === 'EXPIRED') {
            setError(expiredRoomMessage);
            // Expired rooms do not come back, so stop polling the heartbeat.
            stopHeartbeat();
          }
        })
        .catch((cause: unknown) => {
          if (!active) return;
          if (cause instanceof RoomOperationError) {
            if (cause.code === 'ROOM_EXPIRED') {
              setError(expiredRoomMessage);
              stopHeartbeat();
            } else if (cause.code === 'NOT_A_MEMBER') {
              setError('You are no longer a member of this room.');
              stopHeartbeat();
            }
          }
        });
    };

    heartbeat();
    heartbeatTimer = window.setInterval(heartbeat, heartbeatIntervalMs);

    return () => {
      active = false;
      window.clearTimeout(syncTimer);
      stopHeartbeat();
      channelRef.current = null;
      void channel.untrack();
      void supabase.removeChannel(channel);
    };
  }, [player, refresh, roomId]);

  const startGame = useCallback(async () => {
    setIsStarting(true);
    setError(null);

    try {
      const response = await startRoom(roomId);
      setRoom(response.room);
    } catch (cause) {
      setError(
        cause instanceof RoomOperationError
          ? cause.message
          : 'We could not start the game. Please try again.',
      );
    } finally {
      setIsStarting(false);
    }
  }, [roomId]);

  const leaveCurrentRoom = useCallback(async () => {
    setIsLeaving(true);
    setError(null);

    try {
      await leaveRoom(roomId);
      return true;
    } catch (cause) {
      setError(
        cause instanceof RoomOperationError
          ? cause.message
          : 'We could not leave the room. Please try again.',
      );
      return false;
    } finally {
      setIsLeaving(false);
    }
  }, [roomId]);

  const membersWithPresence = useMemo(
    () =>
      members.map((member) => ({
        ...member,
        connectionStatus: onlinePlayerIds.has(member.playerId)
          ? ('online' as const)
          : member.connectionStatus,
      })),
    [members, onlinePlayerIds],
  );

  const host = useMemo(() => {
    const fromMembers = membersWithPresence.find(
      (member) => member.role === 'host',
    );
    if (fromMembers) return fromMembers;
    if (!room) return null;

    const currentPlayer =
      room.hostId === player?.id && player
        ? player
        : null;

    if (!currentPlayer) return null;

    return fallbackMember(
      currentPlayer.id,
      currentPlayer.displayName,
      'host',
      onlinePlayerIds.has(currentPlayer.id) ? 'online' : 'offline',
      currentPlayer.lastSeenAt,
    );
  }, [membersWithPresence, onlinePlayerIds, player, room]);

  const value = useMemo<RoomLobbyContextValue>(
    () => ({
      room,
      members: membersWithPresence,
      host,
      onlinePlayerIds,
      isLoading,
      isStarting,
      isLeaving,
      connectionState,
      error,
      refresh,
      startGame,
      leaveCurrentRoom,
    }),
    [
      room,
      membersWithPresence,
      host,
      onlinePlayerIds,
      isLoading,
      isStarting,
      isLeaving,
      connectionState,
      error,
      refresh,
      startGame,
      leaveCurrentRoom,
    ],
  );

  return (
    <RoomLobbyContext.Provider value={value}>
      {children}
    </RoomLobbyContext.Provider>
  );
}
