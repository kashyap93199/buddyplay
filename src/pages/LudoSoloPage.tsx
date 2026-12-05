import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { VictoryCelebration } from '../components/VictoryCelebration';
import { nextShownProgress } from '../games/ludo/animation';
import { tokenPoint } from '../games/ludo/board';
import { Dice } from '../games/ludo/Dice';
import { LUDO_COLOR_HEX, LudoBoard } from '../games/ludo/LudoBoard';
import { LudoTable } from '../games/ludo/LudoTable';
import { PlayerPanel } from '../games/ludo/PlayerPanel';
import {
  COLORS,
  DEFAULT_RULES,
  autoAction,
  createLudoGame,
  legalTokens,
  moveToken,
  roll,
  rollDie,
  seatColorsFor,
  type Color,
  type LudoEvents,
  type LudoState,
} from '../games/ludo/engine';
import {
  SEAT_NAME,
  burstsFor,
  homeCount,
  seatTitle,
  type Burst,
} from '../games/ludo/presentation';

// Solo Ludo runs in the browser. You are red. Bots take the other seats in turn order.
const HUMAN: Color = 'red';
const BOT_DELAY_MS = 700;
const STEP_MS = 130;
const FORCED_DELAY_MS = 600;
const TOAST_MS = 1800;
const BURST_MS = 760;

// Tokens as drawn: one list of progress values per colour.
type Shown = Partial<Record<Color, number[]>>;

function targetsOf(game: LudoState): Shown {
  const out: Shown = {};
  for (const player of game.players) out[player.color] = [...player.tokens];
  return out;
}

function isSettled(shown: Shown, game: LudoState): boolean {
  return game.players.every((player) => player.tokens.every((target, i) => shown[player.color]?.[i] === target));
}

function stepShown(shown: Shown, game: LudoState): Shown {
  const out: Shown = {};
  for (const player of game.players) {
    out[player.color] = player.tokens.map((target, i) => nextShownProgress(shown[player.color]?.[i] ?? target, target));
  }
  return out;
}

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function tokensOf(game: LudoState, color: Color): number[] {
  return game.players.find((player) => player.color === color)?.tokens ?? [];
}

// Short messages for what just happened. mover is who acted.
function messagesFor(events: LudoEvents, mover: Color): string[] {
  const out: string[] = [];
  if (events.captured.length > 0) {
    out.push(mover === HUMAN ? 'Captured!' : events.captured.includes(HUMAN) ? 'Your token was captured' : 'Captured!');
  }
  if (events.enteredHome) out.push(mover === HUMAN ? 'Token home!' : `${SEAT_NAME[mover]} token home`);
  if (events.threeSixes) out.push(mover === HUMAN ? 'Three sixes - turn lost' : `Three sixes - ${SEAT_NAME[mover]} turn lost`);
  return out;
}

export function LudoSoloPage() {
  const [bots, setBots] = useState<number | null>(null);
  const [game, setGame] = useState<LudoState | null>(null);
  // What is drawn now. It catches up with the engine one square at a time.
  const [shown, setShown] = useState<Shown>({});
  const [rollId, setRollId] = useState(0);
  const [notice, setNotice] = useState('');
  const [toasts, setToasts] = useState<string[]>([]);
  const [bursts, setBursts] = useState<Burst[]>([]);
  const burstSeq = useRef(1);
  const [autoMove, setAutoMove] = useState<boolean>(DEFAULT_RULES.forcedMoveAutoPlay);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const isOver = game?.status === 'FINISHED';
  const settled = !game || isSettled(shown, game);
  const isHumanTurn = !!game && !isOver && game.turn === HUMAN;
  const canRoll = isHumanTurn && game?.phase === 'ROLL' && settled;
  const legal = isHumanTurn && game?.phase === 'MOVE' && settled ? legalTokens(game) : [];

  // Tokens glide one square at a time toward the engine's positions.
  useEffect(() => {
    if (!game || settled) return;
    if (reducedMotion()) {
      setShown(targetsOf(game));
      return;
    }
    const timer = window.setTimeout(() => setShown((current) => stepShown(current, game)), STEP_MS);
    return () => window.clearTimeout(timer);
  }, [game, shown, settled]);

  // Bot turns play themselves after a short pause, once the previous move is drawn.
  useEffect(() => {
    if (!game || isOver || game.turn === HUMAN || !settled) return;
    const timer = window.setTimeout(() => {
      const result = autoAction(game);
      if (!result.ok) return;
      announce(game, result.state, result.events, game.turn);
      setGame(result.state);
      setRollId((n) => n + 1);
      setToasts(messagesFor(result.events, game.turn));
    }, BOT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [game, isOver, settled]);

  // Single legal move: play it after a short delay, unless the player turned this off.
  useEffect(() => {
    if (!autoMove || !game || !settled || !isHumanTurn || game.phase !== 'MOVE' || legal.length !== 1) return;
    const token = legal[0];
    const timer = window.setTimeout(() => applyHuman(token), FORCED_DELAY_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoMove, game, settled, isHumanTurn, legal.length]);

  // Toasts and bursts disappear after a moment.
  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = window.setTimeout(() => setToasts([]), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toasts]);

  useEffect(() => {
    if (bursts.length === 0) return;
    const timer = window.setTimeout(() => setBursts([]), BURST_MS);
    return () => window.clearTimeout(timer);
  }, [bursts]);

  // Space rolls the dice when it is the player's turn. Buttons keep their own Space behaviour.
  useEffect(() => {
    if (!canRoll) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== ' ') return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('button,a,input,select,textarea,[role=button]')) return;
      event.preventDefault();
      handleRoll();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canRoll, game]);

  // Flashes for a finished action, placed where the mover's token landed.
  function announce(before: LudoState, after: LudoState, events: LudoEvents, mover: Color) {
    const found = burstsFor(tokensOf(before, mover), tokensOf(after, mover), events, mover, tokenPoint, burstSeq.current);
    burstSeq.current += found.length;
    if (found.length > 0) setBursts(found);
  }

  function begin(botCount: number) {
    const next = createLudoGame(seatColorsFor(botCount + 1));
    setBots(botCount);
    setGame(next);
    setShown(targetsOf(next));
    setNotice('');
    setToasts([]);
    setBursts([]);
    setConfirmLeave(false);
    setRollId(0);
  }

  function handleRoll() {
    if (!game || !canRoll) return;
    const result = roll(game, rollDie());
    if (!result.ok) {
      setNotice('Roll again.');
      return;
    }
    setNotice('');
    setGame(result.state);
    setRollId((n) => n + 1);
    setToasts(messagesFor(result.events, HUMAN));
  }

  function applyHuman(token: number) {
    if (!game || !isHumanTurn || game.phase !== 'MOVE') return;
    const result = moveToken(game, token);
    if (!result.ok) {
      setNotice('That token cannot move with this roll. Pick another token.');
      return;
    }
    setNotice('');
    announce(game, result.state, result.events, HUMAN);
    setGame(result.state);
    setToasts(messagesFor(result.events, HUMAN));
  }

  if (bots === null || !game) {
    return (
      <div className="ludo-screen pd-ludo pd-game pd-game--ludo">
        <div className="ludo-header">
          <h1>Ludo · Solo</h1>
          <Link to="/play" className="text-sm font-semibold text-white/80 underline">
            Back
          </Link>
        </div>
        <main className="mx-auto mt-6 flex w-full max-w-md flex-col gap-6">
          <p className="text-base text-white/90">You play red. Pick how many bots play with you (1 to 3).</p>
          <div className="grid grid-cols-3 gap-3">
            {[1, 2, 3].map((count) => (
              <Button key={count} onClick={() => begin(count)}>
                {count} bot{count > 1 ? 's' : ''}
              </Button>
            ))}
          </div>
        </main>
      </div>
    );
  }

  const ranking = isOver ? game.ranked : [];
  const winner = ranking[0];
  const turnLabel = isOver
    ? 'Game over'
    : isHumanTurn
      ? game.phase === 'ROLL'
        ? game.lastRoll === 6 && game.sixStreak > 0
          ? 'Rolled a 6 - roll again'
          : 'Your turn - roll the dice'
        : 'Pick a token'
      : `${SEAT_NAME[game.turn]} bot is playing…`;

  const seatsByColor = new Map(game.players.map((player) => [player.color, player]));
  const seatCards = Object.fromEntries(
    COLORS.map((color) => {
      const player = seatsByColor.get(color);
      if (!player) return [color, <PlayerPanel key={color} color={color} title={null} isBot={false} home={0} active={false} online={null} area={color} />];
      const isBot = color !== HUMAN;
      const title = seatTitle({ kind: isBot ? 'BOT' : 'HUMAN', isViewer: color === HUMAN, displayName: null, color });
      return [
        color,
        <PlayerPanel
          key={color}
          color={color}
          title={title}
          isBot={isBot}
          home={homeCount(player.tokens)}
          active={!isOver && game.turn === color}
          online={null}
          area={color}
        />,
      ];
    }),
  ) as Partial<Record<Color, ReactElement>>;

  const shownPlayers = game.players.map((p) => ({ color: p.color, tokens: shown[p.color] ?? p.tokens }));

  const header = (
    <>
      <h1>Ludo · Solo</h1>
      <button type="button" onClick={() => setConfirmLeave(true)} className="text-sm font-semibold text-white/80 underline">
        Leave
      </button>
    </>
  );

  const controls = (
    <>
      <Dice value={game.lastRoll} rollId={rollId} disabled={!canRoll} onRoll={handleRoll} />
      <div className="ludo-turn">
        <p className="ludo-turn-title" aria-live="polite">{turnLabel}</p>
        <p className="ludo-turn-sub">
          Last roll: {game.lastRoll ?? '–'}
          {game.sixStreak > 0 ? ` · six streak ${game.sixStreak}` : ''}
        </p>
        <p className="ludo-turn-toast" role="status">
          {toasts.join(' · ')}
        </p>
        {notice ? <p className="text-xs font-semibold text-rose-200">{notice}</p> : null}
        <label className="mt-1 flex items-center gap-2 text-xs text-white/85">
          <input type="checkbox" checked={autoMove} onChange={(e) => setAutoMove(e.target.checked)} />
          Auto-play a single legal move
        </label>
      </div>
    </>
  );

  const overlay = confirmLeave ? (
    <div className="ludo-overlay" role="presentation">
      <section role="alertdialog" aria-label="Leave game" className="ludo-result-card">
        <p className="ludo-result-title">Leave this game?</p>
        <p className="text-center text-sm text-white/85">Your progress will be lost.</p>
        <div className="ludo-result-actions">
          <Button onClick={() => setConfirmLeave(false)}>Stay</Button>
          <Link to="/play" className="bp-button-secondary flex items-center justify-center rounded-xl px-4 py-3 text-center font-semibold">
            Leave
          </Link>
        </div>
      </section>
    </div>
  ) : isOver ? (
    <div className="ludo-overlay" role="presentation">
      <section aria-label="Final result" className="ludo-result-card">
        <VictoryCelebration
          winnerName={SEAT_NAME[winner]}
          isViewerWinner={winner === HUMAN}
          accent="violet"
        />
        <ol className="ludo-ranking" aria-label="Final ranking">
          {ranking.map((color, index) => (
            <li key={color}>
              <span>
                {index + 1}. <span className="ludo-ranking-swatch" style={{ background: LUDO_COLOR_HEX[color] }} />
                {color === HUMAN ? 'You (red)' : `${SEAT_NAME[color]} bot`}
              </span>
              <span>{homeCount(tokensOf(game, color))}/4 home</span>
            </li>
          ))}
        </ol>
        <div className="ludo-result-actions">
          <Button onClick={() => begin(bots)}>Play again</Button>
          <Link to="/play" className="bp-button-secondary flex items-center justify-center rounded-xl px-4 py-3 text-center font-semibold">
            Back to games
          </Link>
        </div>
      </section>
    </div>
  ) : null;

  return (
    <LudoTable
      header={header}
      seats={seatCards}
      board={
        <LudoBoard
          players={shownPlayers}
          movable={legal}
          movableColor={legal.length ? HUMAN : null}
          dice={legal.length ? game.dice : null}
          onPickToken={applyHuman}
          activeColor={isOver ? null : game.turn}
          bursts={bursts}
        />
      }
      controls={controls}
      overlay={overlay}
    />
  );
}
