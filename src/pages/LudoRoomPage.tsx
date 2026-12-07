import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../components/Button';
import { GameLoading } from '../components/GameLoading';
import { VictoryCelebration } from '../components/VictoryCelebration';
import { Dice } from '../games/ludo/Dice';
import { ludoStateSfx } from '../games/ludo/sfxRules';
import { SoundToggle } from '../components/SoundToggle';
import { useSfxOnChange } from '../lib/useSfxOnChange';
import { useSteppedTokens } from '../games/ludo/useSteppedTokens';
import { keepIfSame } from '../lib/keepIfSame';
import { LUDO_COLOR_HEX, LudoBoard } from '../games/ludo/LudoBoard';
import { LudoTable } from '../games/ludo/LudoTable';
import { PlayerPanel } from '../games/ludo/PlayerPanel';
import { legalTokens, COLORS, type Color } from '../games/ludo/engine';
import { homeCount, seatTitle, SEAT_NAME } from '../games/ludo/presentation';
import {
  botStepLudo,
  loadLudoState,
  moveLudo,
  rollLudo,
  startLudoRoom,
  takeOverLudoSeat,
  ludoMessage,
  type LudoPayload,
} from '../features/ludo/ludoService';
import { usePlayer } from '../features/player/usePlayer';
import { RoomChatPanel } from '../features/chat/RoomChatPanel';
import { heartbeatRoom, leaveRoom, loadRoom, loadRoomMembers } from '../features/rooms/roomService';
import type { Room, RoomMember } from '../features/rooms/types';

const POLL_MS = 2000;
const STEP_MS = 130; // one square per tick, same pace as solo
const FORCED_MOVE_DELAY_MS = 600;
const BOT_STEP_DELAY_MS = 900;
const BOT_STEP_WATCHDOG_MS = 5000;
const HEARTBEAT_MS = 15000;
const TAKEOVER_AFTER_MS = 45000;

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

function errorCode(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : null;
}

// Host-only: offers to take over a human seat after 45 seconds offline. Its own clock, so the page itself
// does not re-render every second.
function TakeoverPanel({
  seats,
  members,
  busy,
  onTakeover,
}: {
  seats: ReadonlyArray<{ color: Color; playerId: string | null }>;
  members: RoomMember[];
  busy: boolean;
  onTakeover: (color: Color) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const overdue = seats.filter((seat) => {
    const member = members.find((m) => m.playerId === seat.playerId);
    const lastSeen = member ? Date.parse(member.lastSeenAt) : 0;
    return !member || now - lastSeen >= TAKEOVER_AFTER_MS;
  });
  if (overdue.length === 0) return null;
  return (
    <div className="mt-1 flex flex-col gap-1">
      <p className="text-xs font-semibold text-amber-200">A player has been offline for 45 seconds.</p>
      <div className="flex flex-wrap gap-2">
        {overdue.map((seat) => (
          <Button key={seat.color} variant="secondary" onClick={() => onTakeover(seat.color)} disabled={busy}>
            Take over {SEAT_NAME[seat.color]}
          </Button>
        ))}
      </div>
    </div>
  );
}

// Seconds left on the turn. Its own one-second tick, so the rest of the page does not re-render each second.
function TurnCountdown({ deadline }: { deadline: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const secondsLeft = Math.max(0, Math.ceil((Date.parse(deadline) - now) / 1000));
  return <>{` · ${secondsLeft}s`}</>;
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
  const [rollId, setRollId] = useState(0);
  // Last roll seen, so the dice tumble once for each new roll (including other players' rolls).
  const seenRoll = useRef<{ match: string; roll: number | null; phase: string } | null>(null);
  const botInFlight = useRef(false);
  const latestBotState = useRef<{ matchId: string; stateVersion: number } | null>(null);

  const refresh = useCallback(async () => {
    if (!roomId) return;
    try {
      const [nextRoom, nextMembers] = await Promise.all([loadRoom(roomId), loadRoomMembers(roomId)]);
      // keepIfSame: a poll with nothing new keeps the old objects, so the screen does not re-render.
      setRoom((prev) => keepIfSame(prev, nextRoom));
      setMembers((prev) => keepIfSame(prev, nextMembers));
      if (nextRoom?.currentMatchId) {
        try {
          const nextPayload = await loadLudoState(nextRoom.currentMatchId);
          setPayload((prev) => keepIfSame(prev, nextPayload));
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
  // Sounds for every server update (own move, other players, bots). A new match is silent.
  useSfxOnChange(board, match?.matchId ?? '', (a, b) => (a && b ? ludoStateSfx(a, b, myColor) : []));
  // Stepped token positions: what is drawn now, one square per tick. Targets are memoised so the
  // stepper does not restart its timer on every render.
  const boardPlayers = useMemo(
    () => (board ? board.players.map((p) => ({ color: p.color, tokens: p.tokens })) : []),
    [board],
  );
  const { rows: drawnRows, settled: tokensSettled } = useSteppedTokens(boardPlayers, match?.matchId ?? '', STEP_MS);
  const drawnPlayers = useMemo(
    () => boardPlayers.map((p) => ({ color: p.color, tokens: drawnRows[p.color] ?? p.tokens })),
    [boardPlayers, drawnRows],
  );
  // Nothing can be moved or rolled until every token has finished its walk, so no move is skipped.
  const movable = myTurn && board?.phase === 'MOVE' && board && tokensSettled ? legalTokens(board) : [];
  // A bot seat is up. Bot turns are played one action at a time by a seated human who is watching.
  const botTurn =
    isLive && !!board?.turn && !!payload?.seats.some((seat) => seat.color === board.turn && seat.kind === 'BOT');

  // Tumble the dice when a new roll arrives: a roll moves the phase to MOVE, or a roll with no legal move passes the turn.
  useEffect(() => {
    if (!match || !board) return;
    const prev = seenRoll.current;
    const now2 = { match: match.matchId, roll: board.lastRoll, phase: board.phase };
    seenRoll.current = now2;
    if (!prev || prev.match !== now2.match) return; // first load of this match: no tumble
    if (board.lastRoll !== null && (board.lastRoll !== prev.roll || (board.phase === 'MOVE' && prev.phase !== 'MOVE'))) {
      setRollId((n) => n + 1);
    }
  }, [match, board]);

  // Bot turns: one bot roll or move per call, so every bot action shows on the board. Any seated
  // human may send it. A stale version means someone else already played this step: just refresh.
  // The driver reads the latest state from a ref on a fixed tick. A watchdog frees the slot if a
  // request hangs, so one stuck call cannot stop the bots.
  useEffect(() => {
    latestBotState.current =
      match && board && mySeat && botTurn && !busy && tokensSettled
        ? { matchId: match.matchId, stateVersion: match.stateVersion }
        : null;
  }, [match, board, mySeat, botTurn, busy, tokensSettled]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = latestBotState.current;
      if (!next || botInFlight.current) return;
      botInFlight.current = true;
      const watchdog = new Promise<never>((_, reject) => {
        window.setTimeout(() => reject(new Error('BOT_STEP_TIMEOUT')), BOT_STEP_WATCHDOG_MS);
      });
      Promise.race([botStepLudo(next.matchId, next.stateVersion), watchdog])
        .then((result) =>
          setPayload((prev) =>
            prev && prev.matchId === next.matchId && result.stateVersion > prev.stateVersion
              ? { ...prev, ...result }
              : prev,
          ),
        )
        .catch((cause: unknown) => {
          if (errorCode(cause) === 'STALE_STATE') void refresh();
          else if (!(cause instanceof Error && cause.message === 'BOT_STEP_TIMEOUT')) setError(errorText(cause));
        })
        .finally(() => {
          botInFlight.current = false;
        });
    }, BOT_STEP_DELAY_MS);
    return () => window.clearInterval(timer);
  }, [refresh]);

  // Single legal move: play it after a short delay, as the solo table does (forced move auto-play).
  // Only the seated player whose turn it is sends it. busy stops a second send while one is in flight.
  useEffect(() => {
    if (busy || !match || !board || !myTurn || board.phase !== 'MOVE' || movable.length !== 1) return;
    const token = movable[0];
    const timer = window.setTimeout(() => handleMove(token), FORCED_MOVE_DELAY_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, match, board, myTurn, movable.length]);

  // Human seats the host could take over. Only the host sees them. TakeoverPanel checks the 45-second rule itself.
  const takeoverCandidates = useMemo(() => {
    if (!payload || !isHost || !isLive) return [];
    return payload.seats.filter((seat) => seat.kind === 'HUMAN' && !!seat.playerId && seat.playerId !== me);
  }, [payload, isHost, isLive, me]);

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
        <GameLoading label="Loading the Ludo room…" />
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

  if (room.gameId !== 'ludo') {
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
    if (!seat) return SEAT_NAME[color];
    if (seat.kind === 'BOT') return `${SEAT_NAME[color]} bot`;
    const name = seat.playerId ? names.get(seat.playerId) ?? 'Player' : 'Player';
    return seat.playerId === me ? `${name} (you)` : name;
  }

  const header = (
    <>
      <div>
        <h1>Ludo</h1>
        <p className="text-xs text-white/80">
          Room code <span className="font-mono font-bold tracking-widest">{room.code}</span>
        </p>
      </div>
      <SoundToggle />
      <Button variant="secondary" onClick={handleLeave} isLoading={busy} loadingLabel="Leaving…">
        Leave
      </Button>
    </>
  );

  // Lobby: before the game starts. Shown as a normal card, above the table area.
  if (!match && room.status !== 'PLAYING' && room.status !== 'COMPLETED') {
    return (
      <div className="ludo-screen pd-ludo pd-game pd-game--ludo">
        <div className="ludo-header">{header}</div>
        <main className="mx-auto flex w-full max-w-md flex-col gap-4">
          {error ? (
            <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800 ring-1 ring-rose-200">
              {error}
            </p>
          ) : null}
          <section className="flex flex-col gap-4 rounded-2xl bg-white p-4 text-slate-900 shadow-sm">
            <h2 className="text-lg font-bold">Lobby</h2>
            <p className="text-sm text-slate-700">Share the code. 2 to 4 players. The game starts with at least 2 humans.</p>
            <p className="text-sm font-semibold text-slate-800">
              {members.length} of {room.capacity} joined
            </p>
            <ul className="flex flex-col gap-2">
              {members.map((member) => (
                <li key={member.playerId} className="flex items-center justify-between text-sm">
                  <span className="font-semibold">
                    {member.displayName}
                    {member.playerId === me ? ' (you)' : ''}
                  </span>
                  <span className="text-slate-600">
                    {member.role === 'host' ? 'Host' : 'Player'}
                    {member.connectionStatus === 'offline' ? ' · offline' : ''}
                  </span>
                </li>
              ))}
              {Array.from({ length: Math.max(0, room.capacity - members.length) }, (_, index) => (
                <li key={`open-seat-${index}`} className="flex items-center justify-between text-sm text-slate-500">
                  <span>Open seat</span>
                  <span>Waiting for a player</span>
                </li>
              ))}
            </ul>
            {isHost ? (
              <div className="flex flex-col gap-3">
                <label className="flex items-center gap-2 text-sm text-slate-800">
                  <input type="checkbox" checked={fillBots} onChange={(event) => setFillBots(event.target.checked)} />
                  Fill empty seats with bots
                </label>
                <Button onClick={handleStart} disabled={members.length < 2} isLoading={busy} loadingLabel="Starting…">
                  Start game
                </Button>
                {members.length < 2 ? <p className="text-sm text-slate-600">Wait for at least one more player to join.</p> : null}
              </div>
            ) : (
              <p className="text-sm text-slate-700">Waiting for the host to start the game.</p>
            )}
          </section>
        </main>
      </div>
    );
  }

  if (!match && (room.status === 'PLAYING' || room.status === 'COMPLETED')) {
    return (
      <div className="ludo-screen pd-ludo pd-game pd-game--ludo">
        <div className="ludo-header">{header}</div>
        <section className="mx-auto flex w-full max-w-md flex-col gap-3 rounded-2xl bg-white p-4 text-slate-900">
          <p className="text-sm">This game is in progress. You are not one of its players.</p>
          <Link to="/play" className="font-semibold underline">Back to games</Link>
        </section>
      </div>
    );
  }

  // The table: this is the same layout as solo.
  const seatCards: Partial<Record<Color, ReactElement>> = {};
  for (const color of COLORS) {
    const seat = seatRows.find((s) => s.color === color);
    const tokens = board?.players.find((p) => p.color === color)?.tokens ?? [];
    if (!seat) {
      seatCards[color] = <PlayerPanel key={color} color={color} title={null} isBot={false} home={0} active={false} online={null} area={color} />;
      continue;
    }
    const isBot = seat.kind === 'BOT';
    const displayName = seat.playerId ? names.get(seat.playerId) ?? null : null;
    const member = seat.playerId ? members.find((m) => m.playerId === seat.playerId) : undefined;
    seatCards[color] = (
      <PlayerPanel
        key={color}
        color={color}
        title={seatTitle({ kind: seat.kind, isViewer: seat.playerId === me, displayName, color })}
        isBot={isBot}
        home={homeCount(tokens)}
        active={isLive && board?.turn === color}
        online={isBot ? null : member ? member.connectionStatus !== 'offline' : false}
        area={color}
      />
    );
  }

  const turnText = finished
    ? 'Game over'
    : myTurn
      ? `Your turn: ${board?.phase === 'ROLL' ? 'roll the dice' : 'pick a token'}`
      : board?.turn
        ? `${seatLabel(board.turn)} is playing`
        : 'Waiting';

  const controls = (
    <>
      <Dice
        value={board?.lastRoll ?? null}
        rollId={rollId}
        disabled={!myTurn || board?.phase !== 'ROLL' || busy || !tokensSettled}
        onRoll={handleRoll}
      />
      <div className="ludo-turn">
        <p className="ludo-turn-title" aria-live="polite">
          {turnText}
          {match?.turnDeadline && !finished && !botTurn ? <TurnCountdown deadline={match.turnDeadline} /> : null}
        </p>
        <p className="ludo-turn-sub">
          Last roll: {board?.lastRoll ?? '–'}
          {board && board.sixStreak > 0 ? ` · six streak ${board.sixStreak}` : ''}
        </p>
        {!mySeat && !finished ? <p className="text-xs text-white/85">You are not playing in this game.</p> : null}
        {error ? <p role="alert" className="text-xs font-semibold text-rose-200">{error}</p> : null}
        {takeoverCandidates.length > 0 ? (
          <TakeoverPanel seats={takeoverCandidates} members={members} busy={busy} onTakeover={handleTakeover} />
        ) : null}
      </div>
    </>
  );

  const overlay = finished ? (
    <div className="ludo-overlay" role="presentation">
      <section aria-label="Final result" className="ludo-result-card">
        <VictoryCelebration
          winnerName={ranking[0] ? SEAT_NAME[ranking[0].color] : null}
          isViewerWinner={ranking[0]?.playerId === me}
          accent="violet"
        />
        <ol className="ludo-ranking" aria-label="Final ranking">
          {ranking.map((seat) => (
            <li key={seat.color}>
              <span>
                {seat.rank}.{' '}
                <span className="ludo-ranking-swatch" style={{ background: LUDO_COLOR_HEX[seat.color] }} />
                {seatLabel(seat.color)}
              </span>
              <span>{homeCount(board?.players.find((p) => p.color === seat.color)?.tokens ?? [])}/4 home</span>
            </li>
          ))}
        </ol>
        <div className="ludo-result-actions">
          <Link to="/play" className="bp-button-primary flex items-center justify-center rounded-xl px-4 py-3 text-center font-semibold">
            Back to games
          </Link>
        </div>
      </section>
    </div>
  ) : null;

  return (
    <>
      <LudoTable
        header={header}
        seats={seatCards}
        board={
          board ? (
            <LudoBoard
              players={drawnPlayers}
              movable={movable}
              movableColor={movable.length ? myColor : null}
              onPickToken={busy ? undefined : handleMove}
              activeColor={isLive ? board.turn : null}
            />
          ) : null
        }
        controls={controls}
        overlay={overlay}
      />
      {match && player && mySeat && !finished ? <RoomChatPanel matchId={match.matchId} meId={player.id} /> : null}
    </>
  );
}
