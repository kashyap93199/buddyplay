import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { BuddyPlayLogo } from '../components/BuddyPlayLogo';
import { Button } from '../components/Button';
import { GameLoading } from '../components/GameLoading';
import {
  ConnectionPill,
  GameStatus,
  PlayerCard,
} from '../components/PlayerCard';
import { usePlayer } from '../features/player/usePlayer';
import type { MatchMove } from '../features/matches/types';
import {
  acceptMatchRematch,
  loadMatch,
  loadMatchResults,
  makeMatchMove,
  MatchOperationError,
  requestMatchRematch,
  type Match,
  type MatchResult,
} from '../features/matches/index';
import {
  leaveRoom,
  loadRoom,
  loadRoomMembers,
  type Room,
  type RoomMember,
} from '../features/rooms/index';
import {
  mergeLoadedRoom,
  nextEndSignal,
  parseRoomRealtimeEvent,
  startFallbackPolling,
  type RoomRealtimeSignal,
} from '../features/rooms/roomRealtime';
import {
  attemptLeaveRoom,
  deriveGameView,
  mergeLoadedMatch,
  ROOMS_PATH,
} from '../features/matches/gameView';
import { evaluateBoard } from '../games/tic-tac-toe/engine';
import { TicTacToeBoard } from '../games/tic-tac-toe/TicTacToeBoard';
import { findWinningLine } from '../games/connect-four/engine';
import { MemoryBoard } from '../games/memory-match/MemoryBoard';
import { DotsBoard } from '../games/dots-and-boxes/DotsBoard';
import { SpsPanel } from '../games/stone-paper-scissors/SpsPanel';
import { GAME_META } from '../features/matches/gameMeta';
import { ConnectFourBoard } from '../games/connect-four/ConnectFourBoard';
import { VictoryCelebration } from '../components/VictoryCelebration';
import { MatchResultDialog } from '../components/MatchResultDialog';
import { getSupabaseClient } from '../services/supabase/client';
import { keepIfSame } from '../lib/keepIfSame';
import { matchSfx } from '../lib/sfxRules';
import { SoundToggle } from '../components/SoundToggle';
import { useSfxOnChange } from '../lib/useSfxOnChange';

type RealtimeMatchEvent = {
  type?: string;
  roomId?: string;
  matchId?: string;
  playerId?: string;
};

type PresencePayload = {
  playerId?: string;
  displayName?: string;
  onlineAt?: string;
};

type PresenceState = Record<string, PresencePayload[]>;

type RematchState =
  | { kind: 'idle' }
  | { kind: 'requested-by-me' }
  | { kind: 'requested-by-opponent' }
  | { kind: 'starting' };

type LoadState = 'loading' | 'ready' | 'missing' | 'error';

type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

const fallbackRefreshMs = 5_000;

function connectionLabel(state: ConnectionState): string {
  switch (state) {
    case 'live':
      return 'Live';
    case 'reconnecting':
      return 'Reconnecting…';
    case 'offline':
      return 'Connection issue';
    default:
      return 'Connecting…';
  }
}

function resultForPlayer(
  results: MatchResult[],
  playerId: string | undefined,
): MatchResult | null {
  if (!playerId) return null;
  return results.find((result) => result.playerId === playerId) ?? null;
}

// One multiplayer screen for every game. The board, title, and colours follow match.gameId.
export function MultiplayerMatchPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const { player, isLoading: isPlayerLoading } = usePlayer();
  const navigate = useNavigate();
  const [match, setMatch] = useState<Match | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [onlinePlayerIds, setOnlinePlayerIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [results, setResults] = useState<MatchResult[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [connectionState, setConnectionState] =
    useState<ConnectionState>('connecting');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [rematch, setRematch] = useState<RematchState>({ kind: 'idle' });
  // Result popup: the key is the match and version, so a new match shows its own popup.
  const [dismissedResultKey, setDismissedResultKey] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Realtime signal that explains an ended game (room_expired or player_left).
  // Used only to choose copy and disable controls; the authoritative state is
  // always the reloaded room and match.
  const [endSignal, setEndSignal] = useState<RoomRealtimeSignal | null>(null);

  const applyMatch = useCallback((nextMatch: Match | null) => {
    if (!nextMatch) {
      setLoadState('missing');
      return;
    }
    // keepIfSame: a poll that finds the same match keeps the old object, so the board does not re-render.
    setMatch((current) => keepIfSame(current, mergeLoadedMatch(current, nextMatch)));
    setLoadState('ready');
    setError(null);
  }, []);

  const refreshMatch = useCallback(
    async (matchId: string) => {
      try {
        const nextMatch = await loadMatch(matchId);
        applyMatch(nextMatch);
        return nextMatch;
      } catch (cause) {
        setError(
          cause instanceof MatchOperationError
            ? cause.message
            : 'We could not load the game. Please try again.',
        );
        setLoadState((current) => (current === 'loading' ? 'error' : current));
        return null;
      }
    },
    [applyMatch],
  );

  const resolveMatch = useCallback(async () => {
    if (!roomId) return null;

    try {
      const [loadedRoom, loadedMembers] = await Promise.all([
        loadRoom(roomId),
        loadRoomMembers(roomId),
      ]);
      setRoom((current) => keepIfSame(current, mergeLoadedRoom(current, loadedRoom)));
      setMembers((current) => keepIfSame(current, loadedMembers));
      if (!loadedRoom?.currentMatchId) {
        setLoadState('missing');
        return null;
      }
      return await refreshMatch(loadedRoom.currentMatchId);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'We could not load this game. Please try again.',
      );
      setLoadState((current) => (current === 'loading' ? 'error' : current));
      return null;
    }
  }, [refreshMatch, roomId]);

  useEffect(() => {
    let active = true;
    void resolveMatch().finally(() => {
      if (!active) return;
      setLoadState((current) => (current === 'loading' ? 'missing' : current));
    });
    return () => {
      active = false;
    };
  }, [resolveMatch]);

  useEffect(() => {
    if (!player || !roomId) return;

    const supabase = getSupabaseClient();
    let active = true;
    let refreshTimer: number | undefined;

    const channel = supabase.channel(`room:${roomId}`, {
      config: {
        private: true,
        presence: { key: player.id },
      },
    });

    const scheduleMatchRefresh = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        if (active) void resolveMatch();
      }, 100);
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
        // Validate the room ID before acting on any event.
        const signal = parseRoomRealtimeEvent(payload, roomId);
        if (signal) {
          // Duplicate events are harmless: nextEndSignal is idempotent and the
          // refresh is coalesced by scheduleMatchRefresh.
          setEndSignal((current) => nextEndSignal(current, signal, player.id));
          scheduleMatchRefresh();
          return;
        }

        const event = payload as RealtimeMatchEvent;
        if (
          event.roomId === roomId &&
          (event.type === 'game_started' ||
            event.type === 'move_made' ||
            event.type === 'game_ended')
        ) {
          if (event.type === 'game_started') {
            setRematch({ kind: 'idle' });
            setEndSignal(null);
          }
          scheduleMatchRefresh();
        } else if (
          event.type === 'rematch_requested' &&
          event.matchId === match?.id
        ) {
          setRematch(
            event.playerId === player.id
              ? { kind: 'requested-by-me' }
              : { kind: 'requested-by-opponent' },
          );
        }
      })
      .on('presence', { event: 'sync' }, syncPresence)
      .on('presence', { event: 'join' }, syncPresence)
      .on('presence', { event: 'leave' }, syncPresence);

    channel.subscribe((status) => {
      if (!active) return;
      if (status === 'SUBSCRIBED') {
        setConnectionState('live');
        void channel.track({
          playerId: player.id,
          displayName: player.displayName,
          onlineAt: new Date().toISOString(),
        });
        scheduleMatchRefresh();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        setConnectionState('offline');
      } else if (status === 'CLOSED') {
        setConnectionState('reconnecting');
      }
    });

    // Fallback polling reloads the room AND the match (see resolveMatch).
    const stopFallback = startFallbackPolling(() => {
      if (active) void resolveMatch();
    }, fallbackRefreshMs);

    return () => {
      active = false;
      window.clearTimeout(refreshTimer);
      stopFallback();
      void channel.untrack();
      void supabase.removeChannel(channel);
    };
  }, [match?.id, player, resolveMatch, roomId]);

  useEffect(() => {
    if (!match || match.status !== 'COMPLETED') {
      setResults([]);
      return;
    }

    let active = true;
    void loadMatchResults(match.id)
      .then((loadedResults) => {
        if (active) setResults(loadedResults);
      })
      .catch(() => {
        if (active) setResults([]);
      });

    return () => {
      active = false;
    };
  }, [match?.id, match?.status]);

  const playerMark = useMemo(() => {
    if (!match || !player) return null;
    if (match.playerXId === player.id) return 'X';
    if (match.playerOId === player.id) return 'O';
    return null;
  }, [match, player]);

  // Only the two line-based games highlight a winning line. The others have none.
  const winningLine = useMemo(() => {
    if (!match) return null;
    if (match.gameId === 'connect-four') return findWinningLine(match.board);
    if (match.gameId === 'tic-tac-toe') return evaluateBoard(match.board).winningLine;
    return null;
  }, [match]);

  // Derived from the reloaded room and match plus the realtime signal. Used by
  // every action so that no control can act on an expired or ended game.
  function currentView() {
    if (!match || !player) return null;
    return deriveGameView({
      viewerId: player.id,
      room,
      match,
      members,
      signal: endSignal,
    });
  }

  // One path for every game. Board games send a cell; Stone Paper Scissors sends a pick.
  async function submitMove(move: MatchMove) {
    const view = currentView();
    if (!match || !player || !playerMark || isSubmitting || !view?.canMove) {
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setMessage(null);

    try {
      const updatedMatch = await makeMatchMove(
        match.id,
        move,
        match.stateVersion,
      );
      setMatch(updatedMatch);
      setMessage('Move played.');
    } catch (cause) {
      if (cause instanceof MatchOperationError) {
        if (cause.match) setMatch(cause.match);
        if (cause.code === 'STALE_STATE') {
          setMessage('The board was updated with the latest move.');
        } else if (cause.code === 'GAME_OVER') {
          setMessage('This round has ended.');
        } else {
          setError(cause.message);
        }
      } else {
        setError('We could not play that move. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRequestRematch() {
    const view = currentView();
    if (!match || !view?.canRequestRematch) return;
    setError(null);
    setMessage(null);
    setRematch({ kind: 'starting' });

    try {
      const result = await requestMatchRematch(match.id);
      setRematch(
        result.requestedBy === player?.id
          ? { kind: 'requested-by-me' }
          : { kind: 'requested-by-opponent' },
      );
      setMessage('Rematch request sent. Waiting for your buddy.');
    } catch (cause) {
      setRematch({ kind: 'idle' });
      setError(
        cause instanceof MatchOperationError
          ? cause.message
          : 'We could not request a rematch. Please try again.',
      );
    }
  }

  async function handleAcceptRematch() {
    const view = currentView();
    if (!match || !view?.canRequestRematch) return;
    setError(null);
    setMessage(null);
    setRematch({ kind: 'starting' });

    try {
      const result = await acceptMatchRematch(match.id);
      setMatch(result.match);
      setRematch({ kind: 'idle' });
      setMessage('Rematch started. Good luck!');
    } catch (cause) {
      setRematch({ kind: 'requested-by-opponent' });
      setError(
        cause instanceof MatchOperationError
          ? cause.message
          : 'We could not start the rematch. Please try again.',
      );
    }
  }

  async function handleLeave() {
    if (!roomId) return;
    setIsLeaving(true);
    // Leaving is never blocked by the expired or ended state.
    const outcome = await attemptLeaveRoom(() => leaveRoom(roomId));
    if (outcome.ok) {
      navigate(ROOMS_PATH, { replace: true });
      return;
    }
    setError(outcome.message);
    setIsLeaving(false);
  }

  // Sounds for each server update (own move, opponent, end of match). Runs for every multiplayer game.
  useSfxOnChange(match, match?.id ?? '', (a, b) => (a && b ? matchSfx(b.gameId, a, b, player?.id ?? '') : []));

  if (isPlayerLoading) {
    return (
      <main className="bp-page flex min-h-dvh items-center justify-center px-6">
        <GameLoading label="Getting your player ready…" />
      </main>
    );
  }

  if (!player) {
    return <Navigate to="/login" replace state={{ from: '/rooms' }} />;
  }

  if (!roomId) {
    return <Navigate to="/rooms" replace />;
  }

  if (loadState === 'loading') {
    return (
      <main className="bp-page flex min-h-dvh items-center justify-center px-6">
        <GameLoading label="Opening the game…" />
      </main>
    );
  }

  if (loadState === 'missing' || !match) {
    return (
      <main className="bp-page flex min-h-dvh items-center justify-center px-5 py-10">
        <section className="bp-panel w-full max-w-md rounded-3xl p-6 text-center sm:p-8">
          <div className="flex justify-center">
            <BuddyPlayLogo />
          </div>
          <h1 className="mt-6 text-2xl font-extrabold tracking-[-0.035em] text-[var(--color-bp-text)]">
            Game not available
          </h1>
          <p className="mt-3 text-sm leading-6 text-[var(--color-bp-muted)]">
            The match has not started, has ended, or is no longer available to
            your player.
          </p>
          {error ? (
            <div className="mt-4">
              <Alert tone="error">{error}</Alert>
            </div>
          ) : null}
          <Button
            className="mt-6 w-full"
            onClick={() => navigate(roomId ? `/rooms/${roomId}` : '/rooms')}
          >
            Back to room
          </Button>
          <Button
            variant="secondary"
            className="mt-3 w-full"
            onClick={() => navigate(ROOMS_PATH, { replace: true })}
          >
            Back to rooms
          </Button>
        </section>
      </main>
    );
  }

  if (loadState === 'error') {
    return (
      <main className="bp-page flex min-h-dvh items-center justify-center px-5 py-10">
        <section className="bp-panel w-full max-w-md rounded-3xl p-6 text-center sm:p-8">
          <div className="flex justify-center">
            <BuddyPlayLogo />
          </div>
          <h1 className="mt-6 text-2xl font-extrabold tracking-[-0.035em] text-[var(--color-bp-text)]">
            We could not open the game
          </h1>
          <p className="mt-3 text-sm leading-6 text-[var(--color-bp-muted)]">
            {error}
          </p>
          <Button className="mt-6 w-full" onClick={() => void resolveMatch()}>
            Try again
          </Button>
          <Button
            variant="secondary"
            className="mt-3 w-full"
            onClick={() => navigate(ROOMS_PATH, { replace: true })}
          >
            Back to rooms
          </Button>
        </section>
      </main>
    );
  }

  const meta = GAME_META[match.gameId];
  const gameTitle = meta.title;
  const isSps = match.gameId === 'stone-paper-scissors';
  const isSeatGame = match.gameId === 'memory-match' || match.gameId === 'dots-and-boxes';
  const firstMark = isSeatGame || isSps ? 'P1' : match.gameId === 'connect-four' ? 'R' : 'X';
  const secondMark = isSeatGame || isSps ? 'P2' : match.gameId === 'connect-four' ? 'Y' : 'O';
  // Stone Paper Scissors is simultaneous, so a seat is "active" until it has picked.
  const xActive = isSps
    ? match.board.pending.P1 === false
    : match.currentTurn === match.playerXId;
  const oActive = isSps
    ? match.board.pending.P2 === false
    : match.currentTurn === match.playerOId;

  const view = deriveGameView({
    viewerId: player.id,
    room,
    match,
    members,
    signal: endSignal,
  });
  const opponentId =
    view.viewerMark === 'X'
      ? match.playerOId
      : view.viewerMark === 'O'
        ? match.playerXId
        : null;
  const myResult = resultForPlayer(results, player.id);
  const opponentResult = resultForPlayer(results, opponentId ?? undefined);
  const isComplete = view.isCompleted;
  const resultKey = `${match.id}:${match.stateVersion}`;
  const showResult = isComplete && dismissedResultKey !== resultKey;

  const playerX = members.find((member) => member.playerId === match.playerXId);
  const playerO = members.find((member) => member.playerId === match.playerOId);
  const playerXName =
    playerMark === 'X' ? player.displayName : playerX?.displayName ?? 'Buddy';
  const playerOName =
    playerMark === 'O' ? player.displayName : playerO?.displayName ?? 'Buddy';
  const playerXRole = playerX?.role === 'host' ? 'Host' : 'Player';
  const playerORole = playerO?.role === 'host' ? 'Host' : 'Player';
  const winnerDisplayName =
    match.winnerId === match.playerXId
      ? playerXName
      : match.winnerId === match.playerOId
        ? playerOName
        : null;
  const playerXOnline =
    connectionState === 'live' &&
    (onlinePlayerIds.has(match.playerXId) || match.playerXId === player.id);
  const playerOOnline =
    connectionState === 'live' &&
    (onlinePlayerIds.has(match.playerOId) || match.playerOId === player.id);

  const opponentDisplayName = playerMark === 'X' ? playerOName : playerXName;
  const boardDisabled = !view.canMove || isSubmitting;

  // The board follows match.gameId. Every board sends its move through submitMove.
  const renderBoard = () => {
    switch (match.gameId) {
      case 'connect-four':
        return (
          <ConnectFourBoard
            board={match.board}
            disabled={boardDisabled}
            winningLine={winningLine}
            onMove={(column) => void submitMove({ cellIndex: column })}
          />
        );
      case 'tic-tac-toe':
        return (
          <TicTacToeBoard
            board={match.board}
            disabled={boardDisabled}
            winningLine={winningLine}
            onMove={(index) => void submitMove({ cellIndex: index })}
          />
        );
      case 'memory-match':
        return (
          <MemoryBoard
            symbols={match.board.symbols}
            matched={match.board.matched}
            disabled={boardDisabled}
            onFlip={(index) => void submitMove({ cellIndex: index })}
          />
        );
      case 'dots-and-boxes':
        return (
          <DotsBoard
            lines={match.board.lines}
            owners={match.board.owners}
            disabled={boardDisabled}
            onLine={(line) => void submitMove({ cellIndex: line })}
          />
        );
      case 'stone-paper-scissors':
        return (
          <SpsPanel
            board={match.board}
            viewerSeat={view.viewerMark === 'O' ? 'P2' : 'P1'}
            viewerName={player.displayName}
            opponentName={opponentDisplayName}
            disabled={boardDisabled}
            onChoose={(choice) => void submitMove({ choice })}
          />
        );
    }
  };

  return (
    <main className={`pd-game pd-game--${match.gameId} bp-page px-5 py-6 sm:px-8 sm:py-8`}>
      <div className="bp-enter mx-auto w-full max-w-lg">
        <div className="flex items-center justify-between gap-4">
          <Link to={`/rooms/${roomId}`} className="bp-link">
            <span aria-hidden="true">←</span>
            Room
          </Link>
          <div className="flex items-center gap-2">
            {room?.code ? (
              <span className="bp-badge">Room {room.code}</span>
            ) : null}
            <SoundToggle />
            <ConnectionPill
              state={connectionState}
              label={connectionLabel(connectionState)}
            />
          </div>
        </div>

        <header className="mt-5 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#b8a5ff]">
            Multiplayer
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-[var(--color-bp-text)] sm:text-4xl">
            {gameTitle}
          </h1>
        </header>

        <section className="mt-6 grid grid-cols-2 gap-3" aria-label="Players">
          <PlayerCard
            name={playerXName}
            mark={firstMark}
            subtitle={`${playerMark === 'X' ? 'You · ' : ''}${playerXRole}`}
            accent={meta.accent}
            active={!view.roomExpired && match.status === 'ACTIVE' && xActive}
            status={playerXOnline ? 'online' : 'offline'}
          />
          <PlayerCard
            name={playerOName}
            mark={secondMark}
            subtitle={`${playerMark === 'O' ? 'You · ' : ''}${playerORole}`}
            active={!view.roomExpired && match.status === 'ACTIVE' && oActive}
            status={playerOOnline ? 'online' : 'offline'}
          />
        </section>

        {error ? (
          <div className="mt-4">
            <Alert tone="error">{error}</Alert>
          </div>
        ) : null}
        {message ? (
          <div className="mt-4">
            <Alert tone="info">{message}</Alert>
          </div>
        ) : null}

        <div
          className="mt-5"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <GameStatus
            tone={view.statusTone}
            heading={view.statusHeading}
            detail={view.statusDetail}
            connection={connectionLabel(connectionState)}
          />
        </div>

        <div className="mt-5">
          {renderBoard()}
        </div>

        {isComplete && !showResult ? (
          <div className="mt-5 flex justify-center">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDismissedResultKey(null)}
            >
              See result
            </Button>
          </div>
        ) : null}

        <div className="mt-6 space-y-3">
          {/* Ended without a result popup (room expired or opponent left). */}
          {!isComplete && view.primaryAction === 'back-to-rooms' ? (
            <Button
              type="button"
              onClick={() => navigate(ROOMS_PATH, { replace: true })}
              className="w-full"
            >
              Back to rooms
            </Button>
          ) : !isComplete && view.primaryAction === 'new-room' ? (
            <Link to={ROOMS_PATH} className="bp-button bp-button-primary w-full">
              Play again with a new room
            </Link>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            isLoading={isLeaving}
            loadingLabel="Leaving…"
            onClick={() => void handleLeave()}
            className="w-full"
          >
            Leave Room
          </Button>
        </div>

        <MatchResultDialog
          open={showResult}
          label="Round result"
          onClose={() => setDismissedResultKey(resultKey)}
        >
          <section className="text-center" aria-label="Round details">
            <VictoryCelebration
              winnerName={winnerDisplayName}
              isViewerWinner={match.winnerId === player.id}
              accent={meta.accent}
              subtitle={
                match.winnerId === player.id
                  ? 'Nicely played. Ready to defend your streak?'
                  : match.winnerId
                    ? 'Good game. The next round is yours to take.'
                    : 'Evenly matched. One more round?'
              }
            />
            {view.notice ? (
              <p className="mt-3 rounded-xl border border-[var(--color-bp-border)] px-4 py-3 text-sm text-[var(--color-bp-muted)]">
                {view.notice}
              </p>
            ) : null}
            {myResult && opponentResult ? (
              <p className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--color-bp-subtle)]">
                Round score: {myResult.score}–{opponentResult.score}
              </p>
            ) : null}
            {!view.canRequestRematch ? null : rematch.kind === 'requested-by-opponent' ? (
              <p className="mt-4 rounded-xl border border-[rgb(121_87_255/0.24)] bg-[rgb(121_87_255/0.08)] px-4 py-3 text-sm font-semibold text-[#c7b8ff]">
                Your buddy wants a rematch!
              </p>
            ) : rematch.kind === 'requested-by-me' ? (
              <p className="mt-4 text-sm text-[var(--color-bp-muted)]">
                Rematch requested. Waiting for your buddy to accept.
              </p>
            ) : rematch.kind === 'starting' ? (
              <p className="mt-4 text-sm text-[var(--color-bp-muted)]">
                Setting up the rematch…
              </p>
            ) : (
              <p className="mt-4 text-xs text-[var(--color-bp-subtle)]">
                Ask your buddy for a rematch, or start a new room.
              </p>
            )}
          </section>

          <div className="mt-5 space-y-3">
            {view.canRequestRematch ? (
              rematch.kind === 'requested-by-opponent' ? (
                <Button
                  type="button"
                  isLoading={false}
                  onClick={() => void handleAcceptRematch()}
                  className="w-full"
                >
                  Accept Rematch
                </Button>
              ) : rematch.kind === 'requested-by-me' ? (
                <Button type="button" disabled className="w-full">
                  Waiting for Buddy…
                </Button>
              ) : rematch.kind === 'starting' ? (
                <Button
                  type="button"
                  isLoading
                  loadingLabel="Setting up…"
                  className="w-full"
                >
                  Rematch
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={() => void handleRequestRematch()}
                  className="w-full"
                >
                  Rematch
                  <span aria-hidden="true">↻</span>
                </Button>
              )
            ) : null}

            {view.primaryAction === 'back-to-rooms' ? (
              <Button
                type="button"
                onClick={() => navigate(ROOMS_PATH, { replace: true })}
                className="w-full"
              >
                Back to rooms
              </Button>
            ) : view.primaryAction === 'new-room' ? (
              <Link
                to={ROOMS_PATH}
                className="bp-button bp-button-secondary w-full"
              >
                Play again with a new room
              </Link>
            ) : null}

            <Button
              type="button"
              variant="secondary"
              onClick={() => setDismissedResultKey(resultKey)}
              className="w-full"
            >
              View board
            </Button>
          </div>
        </MatchResultDialog>
      </div>
    </main>
  );
}