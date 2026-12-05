import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { GameStatus, PlayerCard } from '../components/PlayerCard';
import { VictoryCelebration } from '../components/VictoryCelebration';
import { MatchResultDialog } from '../components/MatchResultDialog';
import { usePlayer } from '../features/player/usePlayer';
import {
  chooseBotColumn,
  createInitialGame,
  makeMove,
  type GameState,
} from '../games/connect-four/engine';
import { ConnectFourBoard } from '../games/connect-four/ConnectFourBoard';
import { singleSfx } from '../lib/sfxRules';
import { SoundToggle } from '../components/SoundToggle';
import { useSfxOnChange } from '../lib/useSfxOnChange';

const botDelayMs = 450;

export function SinglePlayerConnectFourPage() {
  const { player } = usePlayer();
  const [game, setGame] = useState<GameState>(() => createInitialGame());
  // Sounds for each board change (played after render, never inside a setter).
  useSfxOnChange(game, '', (a, b) => singleSfx('connect-four', a, b, 'R'));
  const [resultDismissed, setResultDismissed] = useState(false);
  const playerName = player?.displayName ?? 'You';
  const isBotThinking = game.status === 'IN_PROGRESS' && game.currentTurn === 'Y';

  // Buddy (yellow) plays the medium bot after a short pause so the move is readable.
  useEffect(() => {
    if (!isBotThinking) return;

    const timer = window.setTimeout(() => {
      setGame((current) => {
        if (current.status !== 'IN_PROGRESS' || current.currentTurn !== 'Y') {
          return current;
        }
        const column = chooseBotColumn(current, 'Y');
        const result = makeMove(current, column, 'Y');
        return result.ok ? result.state : current;
      });
    }, botDelayMs);

    return () => window.clearTimeout(timer);
  }, [game.board, game.currentTurn, game.status, isBotThinking]);

  function handleMove(column: number) {
    setGame((current) => {
      if (current.status !== 'IN_PROGRESS' || current.currentTurn !== 'R') {
        return current;
      }
      const result = makeMove(current, column, 'R');
      return result.ok ? result.state : current;
    });
  }

  const isOver = game.status !== 'IN_PROGRESS';
  const youWon = game.status === 'WON' && game.winner === 'R';
  const buddyWon = game.status === 'WON' && game.winner === 'Y';
  const winnerName = youWon ? playerName : buddyWon ? 'Buddy' : null;
  const showResult = isOver && !resultDismissed;

  function startNewRound() {
    setResultDismissed(false);
    setGame(createInitialGame());
  }

  const statusHeading = isOver
    ? ''
    : game.currentTurn === 'R'
      ? 'Your turn'
      : 'Buddy is thinking…';
  const statusDetail = isOver
    ? ''
    : isBotThinking
      ? 'Buddy is choosing a column.'
      : 'Drop a disc in any column that is not full.';

  return (
    <main className="pd-game pd-game--connect-four bp-page px-5 py-6 sm:px-8 sm:py-8">
      <div className="bp-enter mx-auto w-full max-w-lg">
        <div className="flex items-center justify-between gap-4">
          <Link to="/play/connect-four" className="bp-link">
            <span aria-hidden="true">←</span>
            Modes
          </Link>
          <span className="bp-badge bp-badge-rose">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-[#ff5d6c]"
            />
            Single Player
          </span>
        </div>

        <header className="mt-5 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-bp-subtle)]">
            BuddyPlay
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-[var(--color-bp-text)] sm:text-4xl">
            Connect Four
          </h1>
        <div className="mt-3 flex justify-center"><SoundToggle /></div>
        </header>

        <section className="mt-6 grid grid-cols-2 gap-3" aria-label="Players">
          <PlayerCard
            name={playerName}
            mark="R"
            subtitle="You · Red"
            active={game.currentTurn === 'R' && game.status === 'IN_PROGRESS'}
            status="online"
          />
          <PlayerCard
            name="Buddy"
            mark="Y"
            subtitle="Computer · Yellow"
            active={game.currentTurn === 'Y' && game.status === 'IN_PROGRESS'}
            status="neutral"
          />
        </section>

        <div className="mt-5" role="status" aria-live="polite" aria-atomic="true">
          {isOver ? null : (
            <GameStatus
              tone="turn"
              heading={statusHeading}
              detail={statusDetail}
            />
          )}
        </div>

        <div className="mt-5">
          <ConnectFourBoard
            board={game.board}
            disabled={game.status !== 'IN_PROGRESS' || game.currentTurn !== 'R'}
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
          <Link to="/play/connect-four" className="bp-button bp-button-secondary w-full">
            Change mode
          </Link>
        </div>

        <MatchResultDialog
          open={showResult}
          label="Round result"
          onClose={() => setResultDismissed(true)}
        >
          <VictoryCelebration
            winnerName={winnerName}
            isViewerWinner={youWon}
            accent="rose"
            subtitle={
              youWon
                ? 'Four in a row. Nicely played.'
                : buddyWon
                  ? 'Buddy got four in a row this time.'
                  : 'The board is full. Evenly matched.'
            }
          />
          <div className="mt-5 space-y-3">
            <Button type="button" onClick={startNewRound} className="w-full">
              Play again
              <span aria-hidden="true">↻</span>
            </Button>
            <Link to="/play/connect-four" className="bp-button bp-button-secondary w-full">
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
