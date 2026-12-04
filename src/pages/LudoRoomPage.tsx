import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../components/Button';
import { LoadingState } from '../components/LoadingState';
import { LudoBoard } from '../games/ludo/LudoBoard';
import { legalTokens, type Color } from '../games/ludo/engine';
import {
  loadLudoState,
  moveLudo,
  rollLudo,
  startLudoRoom,
  takeOverLudoSeat,
  ludoMessage,
  type LudoPayload,
} from '../features/ludo/ludoService';
import { usePlayer } from '../features/player/usePlayer';
import { heartbeatRoom, leaveRoom, loadRoom, loadRoomMembers } from '../features/rooms/roomService';
import type { Room, RoomMember } from '../features/rooms/types';

const POLL_MS = 2000;
const HEARTBEAT_MS = 15000;
const TAKEOVER_AFTER_MS = 45000;

const COLOR_NAME: Record<Color, string> = {
  red: 'Red',
  green: 'Green',
  yellow: 'Yellow',
  blue: 'Blue',
};

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

function errorCode(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : null;
}

export function LudoRoomPage() {
  const { roomId = '' } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { player } = usePlayer();
  const me = player?.id ?? '';

  const [room, setRoom] = useState<Room | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [payload, setPayload] = useState<LudoPayload | null>(null);
  const [fillBots, setFillBots] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const refresh = useCallback(async () => {
    if (!roomId) return;
    try {
      const [nextRoom, nextMembers] = await Promise.all([loadRoom(roomId), loadRoomMembers(roomId)]);
      setRoom(nextRoom);
      setMembers(nextMembers);
      if (nextRoom?.currentMatchId) {
        try {
          setPayload(await loadLudoState(nextRoom.currentMatchId));
        } catch (cause) {
          // Not a seated human (for example, a player whose seat was taken over). Not an error.
          if (errorCode(cause) !== 'NOT_A_PARTICIPANT') throw cause;
          setPayload(null);
        }
      } else {
        setPayload(null);
      }
      setError('');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setLoaded(true);
    }
  }, [roomId]);

  // Load, then poll. The poll keeps the board and the lobby in step with the server.
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [refresh]);

  // Presence: a seated player who only watches must still send a heartbeat,
  // or the host can take their seat over after 45 seconds.
  useEffect(() => {
    if (!roomId) return;
    const beat = () => {
      heartbeatRoom(roomId).catch((cause: unknown) => {
        if (errorCode(cause) === 'ROOM_EXPIRED') setError(ludoMessage('ROOM_EXPIRED'));
      });
    };
    beat();
    const timer = window.setInterval(beat, HEARTBEAT_MS);
    return () => window.clearInterval(timer);
  }, [roomId]);

  // Clock for the turn timer and takeover checks.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const names = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of members) map.set(member.playerId, member.displayName);
    return map;
  }, [members]);

  const match = payload;
  const mySeat = payload?.seats.find((seat) => seat.playerId === me && seat.kind === 'HUMAN');
  const myColor = mySeat?.color ?? null;
  const isHost = !!room && room.hostId === me;
  const board = match?.board ?? null;
  const isLive = !!match && match.status === 'ACTIVE' && !!board && board.status !== 'FINISHED';
  const myTurn = isLive && !!myColor && board?.turn === myColor;
  const movable = myTurn && board?.phase === 'MOVE' && board ? legalTokens(board) : [];
  const secondsLeft = match?.turnDeadline
    ? Math.max(0, Math.ceil((Date.parse(match.turnDeadline) - now) / 1000))
    : null;

  // Seats held by humans who have been offline for 45 seconds. Only the host can take them.
  const takeoverSeats = useMemo(() => {
    if (!payload || !isHost || !isLive) return [];
    return payload.seats.filter((seat) => {
      if (seat.kind !== 'HUMAN' || !seat.playerId || seat.playerId === me) return false;
      const member = members.find((m) => m.playerId === seat.playerId);
      const lastSeen = member ? Date.parse(member.lastSeenAt) : 0;
      return !member || now - lastSeen >= TAKEOVER_AFTER_MS;
    });
  }, [payload, isHost, isLive, members, me, now]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      const code = errorCode(cause);
      setError(errorText(cause));
      if (code === 'STALE_STATE' || code === 'ROOM_EXPIRED' || code === 'GAME_OVER') {
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  function handleStart() {
    void run(async () => {
      await startLudoRoom(roomId, fillBots);
      await refresh();
    });
  }

  function handleRoll() {
    if (!match || !board) return;
    void run(async () => {
      const result = await rollLudo(match.matchId, match.stateVersion);
      setPayload({ ...match, ...result });
    });
  }

  function handleMove(token: number) {
    if (!match || !board) return;
    void run(async () => {
      const result = await moveLudo(match.matchId, match.stateVersion, token);
      setPayload({ ...match, ...result });
    });
  }

  function handleTakeover(color: Color) {
    void run(async () => {
      await takeOverLudoSeat(roomId, color);
      await refresh();
    });
  }

  async function handleLeave() {
    setBusy(true);
    try {
      await leaveRoom(roomId);
      navigate('/play', { replace: true });
    } catch (cause) {
      setError(errorText(cause));
      setBusy(false);
    }
  }

  if (!loaded) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6">
        <LoadingState label="Loading the Ludo room…" />
      </main>
    );
  }

  if (!room) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-4 px-5 py-8">
        <p className="text-slate-800">This room is not available.</p>
        <Link to="/play" className="font-semibold underline">Back to games</Link>
      </main>
    );
  }

  if (String(room.gameId) !== 'ludo') {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-4 px-5 py-8">
        <p className="text-slate-800">This room is for another game.</p>
        <Link to="/play" className="font-semibold underline">Back to games</Link>
      </main>
    );
  }

  const seatRows = payload?.seats ?? [];
  const finished = match?.status === 'COMPLETED' || board?.status === 'FINISHED';
  const ranking = finished
    ? [...seatRows].filter((seat) => seat.rank !== null).sort((a, b) => (a.rank ?? 9) - (b.rank ?? 9))
    : [];

  function seatLabel(color: Color): string {
    const seat = seatRows.find((s) => s.color === color);
    if (!seat) return COLOR_NAME[color];
    if (seat.kind === 'BOT') return `${COLOR_NAME[color]} (bot)`;
    const name = seat.playerId ? names.get(seat.playerId) ?? 'Buddy' : 'Buddy';
    return seat.playerId === me ? `${name} (you)` : name;
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-4 px-4 py-5">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Ludo</h1>
          <p className="text-sm text-slate-600">
            Room code <span className="font-mono font-bold tracking-widest">{room.code}</span>
          </p>
        </div>
        <Button variant="secondary" onClick={handleLeave} isLoading={busy} loadingLabel="Leaving…">
          Leave
        </Button>
      </header>

      {error ? (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800 ring-1 ring-rose-200">
          {error}
        </p>
      ) : null}

      {!match && room.status !== 'PLAYING' && room.status !== 'COMPLETED' ? (
        <section className="flex flex-col gap-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <h2 className="text-lg font-bold text-slate-900">Lobby</h2>
          <p className="text-sm text-slate-700">
            Share the code. 2 to 4 players. The game starts with at least 2 humans.
          </p>
          <ul className="flex flex-col gap-2">
            {members.map((member) => (
              <li key={member.playerId} className="flex items-center justify-between text-sm">
                <span className="font-semibold text-slate-900">
                  {member.displayName}
                  {member.playerId === me ? ' (you)' : ''}
                </span>
                <span className="text-slate-600">
                  {member.role === 'host' ? 'Host' : 'Player'}
                  {member.connectionStatus === 'offline' ? ' · offline' : ''}
                </span>
              </li>
            ))}
          </ul>

          {isHost ? (
            <div className="flex flex-col gap-3">
              <label className="flex items-center gap-2 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={fillBots}
                  onChange={(event) => setFillBots(event.target.checked)}
                />
                Fill empty seats with bots
              </label>
              <Button
                onClick={handleStart}
                disabled={members.length < 2}
                isLoading={busy}
                loadingLabel="Starting…"
              >
                Start game
              </Button>
              {members.length < 2 ? (
                <p className="text-sm text-slate-600">Wait for at least one more player to join.</p>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-slate-700">Waiting for the host to start the game.</p>
          )}
        </section>
      ) : null}

      {match && board ? (
        <>
          <LudoBoard
            players={board.players.map((p) => ({ color: p.color, tokens: p.tokens }))}
            movable={movable}
            movableColor={movable.length ? myColor : null}
            onPickToken={busy ? undefined : handleMove}
            activeColor={isLive ? board.turn : null}
          />

          <section aria-live="polite" className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            {finished ? (
              <p className="text-base font-bold text-slate-900">Game over</p>
            ) : myTurn ? (
              <p className="text-base font-bold text-slate-900">
                Your turn: {board.phase === 'ROLL' ? 'roll the dice' : 'pick a token'}
                {secondsLeft !== null ? ` · ${secondsLeft}s` : ''}
              </p>
            ) : (
              <p className="text-base font-semibold text-slate-800">
                {board.turn ? `${seatLabel(board.turn)} is playing` : 'Waiting'}
                {secondsLeft !== null ? ` · ${secondsLeft}s` : ''}
              </p>
            )}
            <p className="text-sm text-slate-600">
              Dice: {board.lastRoll ?? '–'}
              {board.sixStreak > 0 ? ` · six streak ${board.sixStreak}` : ''}
            </p>
            {!mySeat && !finished ? (
              <p className="text-sm text-slate-600">You are not playing in this game.</p>
            ) : null}
            {myTurn && board.phase === 'ROLL' ? (
              <Button onClick={handleRoll} isLoading={busy} loadingLabel="Rolling…">
                Roll the dice
              </Button>
            ) : null}
            {takeoverSeats.length > 0 ? (
              <div className="flex flex-col gap-2 rounded-xl bg-amber-50 p-3 ring-1 ring-amber-200">
                <p className="text-sm font-semibold text-slate-900">A player has been offline for 45 seconds.</p>
                {takeoverSeats.map((seat) => (
                  <Button
                    key={seat.color}
                    variant="secondary"
                    onClick={() => handleTakeover(seat.color)}
                    disabled={busy}
                  >
                    Take over the {COLOR_NAME[seat.color]} seat
                  </Button>
                ))}
              </div>
            ) : null}
          </section>

          {finished ? (
            <section className="flex flex-col gap-3 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200">
              <h2 className="text-lg font-extrabold text-slate-900">Final ranking</h2>
              <ol className="flex flex-col gap-1 text-sm text-slate-800">
                {ranking.map((seat) => (
                  <li key={seat.color}>
                    {seat.rank}. {seatLabel(seat.color)}
                  </li>
                ))}
              </ol>
              <Link to="/play" className="bp-button-secondary flex items-center justify-center rounded-xl px-4 py-3 text-center font-semibold">
                Back to games
              </Link>
            </section>
          ) : null}
        </>
      ) : null}

      {!match && (room.status === 'PLAYING' || room.status === 'COMPLETED') ? (
        <section className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <p className="text-sm text-slate-800">
            This game is in progress. You are not one of its players.
          </p>
          <Link to="/play" className="font-semibold underline">Back to games</Link>
        </section>
      ) : null}
    </main>
  );
}
