import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { LudoBoard } from '../games/ludo/LudoBoard';
import {
  COLORS,
  autoAction,
  createLudoGame,
  legalTokens,
  moveToken,
  roll,
  rollDie,
  type Color,
  type LudoState,
} from '../games/ludo/engine';

// Solo Ludo runs in the browser. You are red. Bots take the next colours in turn order.
const HUMAN: Color = 'red';
const BOT_DELAY_MS = 700;

const NAMES: Record<Color, string> = {
  red: 'Red',
  green: 'Green',
  yellow: 'Yellow',
  blue: 'Blue',
};

function seatsFor(bots: number): Color[] {
  return COLORS.slice(0, bots + 1) as Color[];
}

export function LudoSoloPage() {
  const [bots, setBots] = useState<number | null>(null);
  const [game, setGame] = useState<LudoState | null>(null);
  const [notice, setNotice] = useState('');

  const isOver = game?.status === 'FINISHED';
  const isHumanTurn = !!game && !isOver && game.turn === HUMAN;
  const humanMoves = isHumanTurn && game?.phase === 'MOVE' ? legalTokens(game) : [];

  // Bot turns play themselves after a short pause, so the human can follow.
  useEffect(() => {
    if (!game || isOver || game.turn === HUMAN) return;
    const timer = window.setTimeout(() => {
      setGame((current) => {
        if (!current || current.status === 'FINISHED' || current.turn === HUMAN) return current;
        const result = autoAction(current);
        return result.ok ? result.state : current;
      });
    }, BOT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [game, isOver]);

  function begin(botCount: number) {
    setBots(botCount);
    setGame(createLudoGame(seatsFor(botCount)));
    setNotice('');
  }

  function handleRoll() {
    if (!game || !isHumanTurn || game.phase !== 'ROLL') return;
    const result = roll(game, rollDie());
    if (!result.ok) {
      setNotice('Roll again.');
      return;
    }
    setNotice('');
    setGame(result.state);
  }

  function handleMove(token: number) {
    if (!game || !isHumanTurn || game.phase !== 'MOVE') return;
    const result = moveToken(game, token);
    if (!result.ok) {
      setNotice('That token cannot move with this roll. Pick another token.');
      return;
    }
    setNotice('');
    setGame(result.state);
  }

  if (bots === null || !game) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-6 px-5 py-8">
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-extrabold text-slate-900">Ludo — Solo</h1>
          <Link to="/play" className="text-sm font-semibold text-slate-600 underline">
            Back
          </Link>
        </header>
        <p className="text-slate-700">
          You play red. Pick how many bots play with you (1 to 3).
        </p>
        <div className="grid grid-cols-3 gap-3">
          {[1, 2, 3].map((count) => (
            <Button key={count} onClick={() => begin(count)}>
              {count} bot{count > 1 ? 's' : ''}
            </Button>
          ))}
        </div>
      </main>
    );
  }

  const ranking = isOver ? game.ranked : [];
  const turnLabel = isOver
    ? 'Game over'
    : isHumanTurn
      ? game.phase === 'ROLL'
        ? 'Your turn: roll the dice'
        : 'Your turn: pick a token'
      : `${NAMES[game.turn]} bot is playing…`;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-4 px-4 py-5">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-extrabold text-slate-900">Ludo — Solo</h1>
        <Link to="/play" className="text-sm font-semibold text-slate-600 underline">
          Leave
        </Link>
      </header>

      <LudoBoard
        players={game.players.map((p) => ({ color: p.color, tokens: p.tokens }))}
        movable={humanMoves}
        movableColor={humanMoves.length ? HUMAN : null}
        onPickToken={handleMove}
        activeColor={isOver ? null : game.turn}
      />

      <section
        aria-live="polite"
        className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200"
      >
        <p className="text-base font-bold text-slate-900">{turnLabel}</p>
        <p className="text-sm text-slate-600">
          Dice: {game.lastRoll ?? '–'}
          {game.sixStreak > 0 ? ` · six streak ${game.sixStreak}` : ''}
        </p>
        {notice ? <p className="text-sm font-semibold text-rose-700">{notice}</p> : null}
        {isHumanTurn && game.phase === 'ROLL' ? (
          <Button onClick={handleRoll}>Roll the dice</Button>
        ) : null}
      </section>

      {isOver ? (
        <section className="flex flex-col gap-3 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200">
          <h2 className="text-lg font-extrabold text-slate-900">
            {ranking[0] === HUMAN ? 'You won!' : `${NAMES[ranking[0]]} won`}
          </h2>
          <ol className="flex flex-col gap-1 text-sm text-slate-800">
            {ranking.map((color, index) => (
              <li key={color}>
                {index + 1}. {NAMES[color]}
                {color === HUMAN ? ' (you)' : ' (bot)'}
              </li>
            ))}
          </ol>
          <div className="grid grid-cols-2 gap-3">
            <Button onClick={() => begin(bots)}>Play again</Button>
            <Link
              to="/play"
              className="bp-button-secondary flex items-center justify-center rounded-xl px-4 py-3 text-center font-semibold"
            >
              Back to games
            </Link>
          </div>
        </section>
      ) : null}
    </main>
  );
}
