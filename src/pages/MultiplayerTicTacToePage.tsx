import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { LoadingState } from '../components/LoadingState';
import { usePlayer } from '../features/player/usePlayer';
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
import { leaveRoom, loadRoom, type Room } from '../features/rooms/index';
import { evaluateBoard } from '../games/tic-tac-toe/engine';
import { TicTacToeBoard } from '../games/tic-tac-toe/TicTacToeBoard';
import { getSupabaseClient } from '../services/supabase/client';

type RealtimeMatchEvent = {
  type?: string;
  roomId?: string;
  matchId?: string;
  playerId?: string;
};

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

export function MultiplayerTicTacToePage() {
  const { roomId } = useParams<{ roomId: string }>();
  const { player, isLoading: isPlayerLoading } = usePlayer();
  const navigate = useNavigate();
  const [match, setMatch] = useState<Match | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [results, setResults] = useState<MatchResult[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [connectionState, setConnectionState] =
    useState<ConnectionState>('connecting');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [rematch, setRematch] = useState<RematchState>({ kind: 'idle' });
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const applyMatch = useCallback((nextMatch: Match | null) => {
    if (!nextMatch) {
      setLoadState('missing');
      return;
    }
    setMatch((current) => {
      if (
        current?.id === nextMatch.id &&
        current.stateVersion > nextMatch.stateVersion
      ) {
        return current;
      }
      return nextMatch;
    });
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
      const loadedRoom = await loadRoom(roomId);
      setRoom(loadedRoom);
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

    channel
      .on('broadcast', { event: 'room_event' }, ({ payload }) => {
        const event = payload as RealtimeMatchEvent;
        if (
          event.roomId === roomId &&
          (event.type === 'game_started' ||
            event.type === 'move_made' ||
            event.type === 'game_ended' ||
            event.type === 'player_left')
        ) {
          if (event.type === 'game_started') {
            setRematch({ kind: 'idle' });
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
      .on('presence', { event: 'sync' }, () => undefined);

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

    const fallback = window.setInterval(() => {
      if (active) void resolveMatch();
    }, fallbackRefreshMs);

    return () => {
      active = false;
      window.clearTimeout(refreshTimer);
      window.clearInterval(fallback);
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

  const winningLine = useMemo(
    () => (match ? evaluateBoard(match.board).winningLine : null),
    [match],
  );

  async function handleMove(cellIndex: number) {
    if (
      !match ||
      !player ||
      !playerMark ||
      match.status !== 'ACTIVE' ||
      match.currentTurn !== player.id ||
      isSubmitting
    ) {
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setMessage(null);

    try {
      const updatedMatch = await makeMatchMove(
        match.id,
        cellIndex,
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
    if (!match) return;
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
    if (!match) return;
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
    try {
      await leaveRoom(roomId);
      navigate('/rooms', { replace: true });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'We could not leave the room. Please try again.',
      );
      setIsLeaving(false);
    }
  }

  if (isPlayerLoading) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6">
        <LoadingState label="Getting your player ready…" />
      </main>
    );
  }

  if (!player) {
    return <Navigate to="/setup" replace state={{ from: '/rooms' }} />;
  }

  if (!roomId) {
    return <Navigate to="/rooms" replace />;
  }

  if (loadState === 'loading') {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6">
        <LoadingState label="Opening the game…" />
      </main>
    );
  }

  if (loadState === 'missing' || !match) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-5 py-10">
        <section className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
          <p className="text-sm font-bold text-indigo-600">BuddyPlay</p>
          <h1 className="mt-3 text-2xl font-bold text-slate-900">
            Game not available
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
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
        </section>
      </main>
    );
  }

  if (loadState === 'error') {
    return (
      <main className="flex min-h-dvh items-center justify-center px-5 py-10">
        <section className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
          <p className="text-sm font-bold text-indigo-600">BuddyPlay</p>
          <h1 className="mt-3 text-2xl font-bold text-slate-900">
            We could not open the game
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">{error}</p>
          <Button className="mt-6 w-full" onClick={() => void resolveMatch()}>
            Try again
          </Button>
        </section>
      </main>
    );
  }

  const isMyTurn =
    match.status === 'ACTIVE' && match.currentTurn === player.id;
  const opponentId =
    playerMark === 'X'
      ? match.playerOId
      : playerMark === 'O'
        ? match.playerXId
        : null;
  const myResult = resultForPlayer(results, player.id);
  const opponentResult = resultForPlayer(results, opponentId ?? undefined);
  const isComplete = match.status === 'COMPLETED';
  const isAbandoned = match.status === 'ABANDONED';

  let statusHeading = 'Waiting for the round…';
  let statusDetail = 'The latest board is shown.';

  if (isComplete) {
    if (match.winnerId === player.id) {
      statusHeading = 'You win!';
      statusDetail = 'Three in a row. Great game.';
    } else if (match.winnerId) {
      statusHeading = 'Buddy wins!';
      statusDetail = 'Good game. Ready for another round?';
    } else {
      statusHeading = 'It’s a draw!';
      statusDetail = 'No empty squares left.';
    }
  } else if (isAbandoned) {
    statusHeading = 'Round ended';
    statusDetail = 'A player left the room, so this match is over.';
  } else if (isMyTurn) {
    statusHeading = 'Your turn';
    statusDetail = 'Choose any empty square.';
  } else {
    statusHeading = 'Buddy’s turn';
    statusDetail = 'Wait for your buddy to choose a square.';
  }

  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto w-full max-w-lg">
        <div className="flex items-center justify-between gap-4">
          <Link
            to={`/rooms/${roomId}`}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-indigo-700 hover:text-indigo-900"
          >
            ← Room
          </Link>
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
            Multiplayer
          </span>
        </div>

        <header className="mt-3 text-center">
          <p className="text-sm font-bold text-indigo-600">BuddyPlay</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Tic-Tac-Toe
          </h1>
          {room?.code ? (
            <p className="mt-1 text-xs font-semibold tracking-widest text-slate-500">
              ROOM {room.code}
            </p>
          ) : null}
        </header>

        <section className="mt-6 grid grid-cols-2 gap-3" aria-label="Players">
          <div
            className={`rounded-xl border p-4 text-center ${
              match.status === 'ACTIVE' && match.currentTurn === match.playerXId
                ? 'border-indigo-500 bg-indigo-50'
                : 'border-slate-200 bg-white'
            }`}
          >
            <p className="truncate text-sm font-semibold text-slate-700">
              {playerMark === 'X' ? player.displayName : 'Buddy'}
            </p>
            <p className="mt-1 text-2xl font-extrabold text-indigo-700">X</p>
            <p className="mt-1 text-xs text-slate-500">
              {playerMark === 'X' ? 'You · Host' : 'Host'}
            </p>
          </div>
          <div
            className={`rounded-xl border p-4 text-center ${
              match.status === 'ACTIVE' && match.currentTurn === match.playerOId
                ? 'border-indigo-500 bg-indigo-50'
                : 'border-slate-200 bg-white'
            }`}
          >
            <p className="truncate text-sm font-semibold text-slate-700">
              {playerMark === 'O' ? player.displayName : 'Buddy'}
            </p>
            <p className="mt-1 text-2xl font-extrabold text-slate-700">O</p>
            <p className="mt-1 text-xs text-slate-500">
              {playerMark === 'O' ? 'You' : 'Player'}
            </p>
          </div>
        </section>

        <div className="mt-4 flex items-center justify-center gap-2 text-sm text-slate-500">
          <span
            aria-hidden="true"
            className={`size-2 rounded-full ${
              connectionState === 'live'
                ? 'bg-emerald-500'
                : connectionState === 'offline'
                  ? 'bg-red-500'
                  : 'bg-amber-500'
            }`}
          />
          <span>{connectionLabel(connectionState)}</span>
        </div>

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
          className="mt-4 min-h-14 text-center"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <p
            className={`text-lg font-bold ${
              isComplete && match.winnerId === player.id
                ? 'text-emerald-700'
                : 'text-slate-800'
            }`}
          >
            {statusHeading}
          </p>
          <p className="mt-1 text-sm text-slate-500">{statusDetail}</p>
        </div>

        <div className="mt-4">
          <TicTacToeBoard
            board={match.board}
            disabled={!isMyTurn || isSubmitting}
            winningLine={winningLine}
            onMove={(index) => void handleMove(index)}
          />
        </div>

        {isComplete ? (
          <section
            className="mt-5 rounded-xl border border-slate-200 bg-white p-5 text-center shadow-sm"
            aria-label="Final result"
          >
            <h2 className="text-base font-bold text-slate-900">Final result</h2>
            <p className="mt-2 text-sm text-slate-600">
              {match.winnerId === player.id
                ? 'You won this round.'
                : match.winnerId
                  ? 'Your buddy won this round.'
                  : 'This round was a draw.'}
            </p>
            {myResult && opponentResult ? (
              <p className="mt-1 text-xs text-slate-500">
                Score: {myResult.score}–{opponentResult.score}
              </p>
            ) : null}
            {rematch.kind === 'requested-by-opponent' ? (
              <p className="mt-3 text-sm font-semibold text-indigo-700">
                Your buddy wants a rematch!
              </p>
            ) : rematch.kind === 'requested-by-me' ? (
              <p className="mt-3 text-sm text-slate-500">
                Rematch requested. Waiting for your buddy to accept.
              </p>
            ) : rematch.kind === 'starting' ? (
              <p className="mt-3 text-sm text-slate-500">
                Setting up the rematch…
              </p>
            ) : (
              <p className="mt-3 text-xs text-slate-500">
                Ask your buddy for a rematch, or start a new room.
              </p>
            )}
          </section>
        ) : null}

        <div className="mt-6 space-y-3">
          {isComplete ? (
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
              </Button>
            )
          ) : null}

          {isComplete || isAbandoned ? (
            <Link
              to="/rooms"
              className={`inline-flex min-h-11 w-full items-center justify-center rounded-lg px-5 py-2.5 text-sm font-semibold transition-colors duration-150 ${
                isComplete
                  ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  : 'bg-indigo-600 text-white hover:bg-indigo-700'
              }`}
            >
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
      </div>
    </main>
  );
}
