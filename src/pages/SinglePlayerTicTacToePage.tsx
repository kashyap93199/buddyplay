import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { usePlayer } from '../features/player/usePlayer';
import {
  chooseBotMove,
  createInitialGame,
  makeMove,
  type GameState,
} from '../games/tic-tac-toe/engine';
import { TicTacToeBoard } from '../games/tic-tac-toe/TicTacToeBoard';

const botDelayMs = 450;

function statusMessage(state: GameState, playerName: string): string {
  if (state.status === 'WON') {
    return state.winner === 'X' ? `${playerName} wins!` : 'Buddy wins!';
  }
  if (state.status === 'DRAW') return 'It’s a draw!';
  return state.currentTurn === 'X' ? 'Your turn' : 'Buddy is thinking…';
}

export function SinglePlayerTicTacToePage() {
  const { player } = usePlayer();
  const [game, setGame] = useState<GameState>(() => createInitialGame());
  const playerName = player?.displayName ?? 'You';
  const isBotThinking = game.status === 'IN_PROGRESS' && game.currentTurn === 'O';

  useEffect(() => {
    if (!isBotThinking) return;

    const timer = window.setTimeout(() => {
      setGame((current) => {
        if (current.status !== 'IN_PROGRESS' || current.currentTurn !== 'O') {
          return current;
        }

        const botMove = chooseBotMove(current.board, 'O');
        if (botMove === null) return current;

        const result = makeMove(current, botMove, 'O');
        return result.ok ? result.state : current;
      });
    }, botDelayMs);

    return () => window.clearTimeout(timer);
  }, [game.board, game.currentTurn, game.status, isBotThinking]);

  function handleMove(index: number) {
    setGame((current) => {
      if (current.status !== 'IN_PROGRESS' || current.currentTurn !== 'X') {
        return current;
      }
      const result = makeMove(current, index, 'X');
      return result.ok ? result.state : current;
    });
  }

  const status = statusMessage(game, playerName);

  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto w-full max-w-lg">
        <div className="flex items-center justify-between gap-4">
          <Link
            to="/play/tic-tac-toe"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-indigo-700 hover:text-indigo-900"
          >
            ← Modes
          </Link>
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
            Single Player
          </span>
        </div>

        <header className="mt-3 text-center">
          <p className="text-sm font-bold text-indigo-600">BuddyPlay</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Tic-Tac-Toe
          </h1>
        </header>

        <section
          className="mt-6 grid grid-cols-2 gap-3"
          aria-label="Players"
        >
          <div
            className={`rounded-xl border p-4 text-center ${
              game.currentTurn === 'X' && game.status === 'IN_PROGRESS'
                ? 'border-indigo-500 bg-indigo-50'
                : 'border-slate-200 bg-white'
            }`}
          >
            <p className="truncate text-sm font-semibold text-slate-700">
              {playerName}
            </p>
            <p className="mt-1 text-2xl font-extrabold text-indigo-700">X</p>
            <p className="mt-1 text-xs text-slate-500">You</p>
          </div>
          <div
            className={`rounded-xl border p-4 text-center ${
              game.currentTurn === 'O' && game.status === 'IN_PROGRESS'
                ? 'border-indigo-500 bg-indigo-50'
                : 'border-slate-200 bg-white'
            }`}
          >
            <p className="truncate text-sm font-semibold text-slate-700">Buddy</p>
            <p className="mt-1 text-2xl font-extrabold text-slate-700">O</p>
            <p className="mt-1 text-xs text-slate-500">Computer</p>
          </div>
        </section>

        <div
          className="mt-5 min-h-12 text-center"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <p
            className={`text-lg font-bold ${
              game.status === 'WON'
                ? game.winner === 'X'
                  ? 'text-emerald-700'
                  : 'text-slate-800'
                : 'text-slate-800'
            }`}
          >
            {status}
          </p>
          {game.status === 'IN_PROGRESS' ? (
            <p className="mt-1 text-sm text-slate-500">
              {isBotThinking
                ? 'Buddy is choosing an empty square.'
                : 'Choose any empty square.'}
            </p>
          ) : null}
        </div>

        <div className="mt-4">
          <TicTacToeBoard
            board={game.board}
            disabled={game.status !== 'IN_PROGRESS' || game.currentTurn !== 'X'}
            winningLine={game.winningLine}
            onMove={handleMove}
          />
        </div>

        <div className="mt-6 space-y-3">
          {game.status !== 'IN_PROGRESS' ? (
            <Button
              type="button"
              onClick={() => setGame(createInitialGame())}
              className="w-full"
            >
              Play again
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setGame(createInitialGame())}
              className="w-full"
            >
              Restart round
            </Button>
          )}
          <Link
            to="/play/tic-tac-toe"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors duration-150 hover:bg-slate-50"
          >
            Change mode
          </Link>
        </div>
      </div>
    </main>
  );
}
