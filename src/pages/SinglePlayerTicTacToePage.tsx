import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { GameStatus, PlayerCard } from '../components/PlayerCard';
import { MatchResultDialog } from '../components/MatchResultDialog';
import { VictoryCelebration } from '../components/VictoryCelebration';
import { usePlayer } from '../features/player/usePlayer';
import {
  chooseBotMove,
  createInitialGame,
  makeMove,
  type GameState,
} from '../games/tic-tac-toe/engine';
import { TicTacToeBoard } from '../games/tic-tac-toe/TicTacToeBoard';
import { singleSfx } from '../lib/sfxRules';
import { SoundToggle } from '../components/SoundToggle';
import { useSfxOnChange } from '../lib/useSfxOnChange';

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
  // Sounds for each board change (played after render, never inside a setter).
  useSfxOnChange(game, '', (a, b) => singleSfx('tic-tac-toe', a, b, 'X'));
  const [resultDismissed, setResultDismissed] = useState(false);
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
  const isOver = game.status !== 'IN_PROGRESS';
  const showResult = isOver && !resultDismissed;
  const winnerName =
    game.status === 'WON' ? (game.winner === 'X' ? playerName : 'Buddy') : null;

  function startNewRound() {
    setResultDismissed(false);
    setGame(createInitialGame());
  }
  const isWinner = game.status === 'WON' && game.winner === 'X';
  const isDefeat = game.status === 'WON' && game.winner === 'O';
  const statusTone =
    game.status === 'DRAW'
      ? 'draw'
      : isWinner
        ? 'success'
        : isDefeat
          ? 'danger'
          : 'turn';
  const statusDetail =
    game.status === 'IN_PROGRESS'
      ? isBotThinking
        ? 'Buddy is choosing an empty square.'
        : 'Choose any empty square.'
      : game.status === 'DRAW'
        ? 'No empty squares left. Start a fresh round.'
        : isWinner
          ? 'Three in a row. Nicely played.'
          : 'Good game. Your next round starts here.';

  return (
    <main className="pd-game pd-game--tic-tac-toe bp-page px-5 py-6 sm:px-8 sm:py-8">
      <div className="bp-enter mx-auto w-full max-w-lg">
        <div className="flex items-center justify-between gap-4">
          <Link to="/play/tic-tac-toe" className="bp-link">
            <span aria-hidden="true">←</span>
            Modes
          </Link>
          <span className="bp-badge bp-badge-violet">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-[var(--color-bp-primary)]"
            />
            Single Player
          </span>
        </div>

        <header className="mt-5 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-bp-subtle)]">
            BuddyPlay
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-[var(--color-bp-text)] sm:text-4xl">
            Tic-Tac-Toe
          </h1>
        <div className="mt-3 flex justify-center"><SoundToggle /></div>
        </header>

        <section className="mt-6 grid grid-cols-2 gap-3" aria-label="Players">
          <PlayerCard
            name={playerName}
            mark="X"
            subtitle="You"
            active={game.currentTurn === 'X' && game.status === 'IN_PROGRESS'}
            status="online"
          />
          <PlayerCard
            name="Buddy"
            mark="O"
            subtitle="Computer"
            active={game.currentTurn === 'O' && game.status === 'IN_PROGRESS'}
            status="neutral"
          />
        </section>

        <div
          className="mt-5"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <GameStatus
            tone={statusTone}
            heading={status}
            detail={statusDetail}
          />
        </div>

        <div className="mt-5">
          <TicTacToeBoard
            board={game.board}
            disabled={game.status !== 'IN_PROGRESS' || game.currentTurn !== 'X'}
            winningLine={game.winningLine}
            onMove={handleMove}
          />
        </div>

        <div className="mt-6 space-y-3">
          {isOver ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setResultDismissed(false)}
              className="w-full"
            >
              See result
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
            className="bp-button bp-button-secondary w-full"
          >
            Change mode
          </Link>
        </div>

        <MatchResultDialog
          open={showResult}
          label="Round result"
          onClose={() => setResultDismissed(true)}
        >
          <VictoryCelebration
            winnerName={game.status === 'DRAW' ? null : winnerName}
            isViewerWinner={game.status === 'WON' && game.winner === 'X'}
            accent="violet"
            subtitle={
              game.status === 'DRAW'
                ? 'No empty squares left. Evenly matched.'
                : game.winner === 'X'
                  ? 'Three in a row. Nicely played.'
                  : 'Good game. Your next round starts here.'
            }
          />
          <div className="mt-5 space-y-3">
            <Button type="button" onClick={startNewRound} className="w-full">
              Play again
              <span aria-hidden="true">↻</span>
            </Button>
            <Link to="/play/tic-tac-toe" className="bp-button bp-button-secondary w-full">
              Change mode
            </Link>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setResultDismissed(true)}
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