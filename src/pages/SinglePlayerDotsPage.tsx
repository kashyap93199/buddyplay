import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { GameStatus, PlayerCard } from '../components/PlayerCard';
import { VictoryCelebration } from '../components/VictoryCelebration';
import { MatchResultDialog } from '../components/MatchResultDialog';
import { usePlayer } from '../features/player/usePlayer';
import {
  chooseBotLine,
  createInitialGame,
  drawLine,
  type GameState,
} from '../games/dots-and-boxes/engine';
import { DotsBoard } from '../games/dots-and-boxes/DotsBoard';
import { singleSfx } from '../lib/sfxRules';
import { SoundToggle } from '../components/SoundToggle';
import { useSfxOnChange } from '../lib/useSfxOnChange';

const botDelayMs = 650;

export function SinglePlayerDotsPage() {
  const { player } = usePlayer();
  const [game, setGame] = useState<GameState>(() => createInitialGame());
  // Sounds for each board change (played after render, never inside a setter).
  useSfxOnChange(game, '', (a, b) => singleSfx('dots-and-boxes', a, b, 'P1'));
  const [lastLine, setLastLine] = useState<number | null>(null);
  const [resultDismissed, setResultDismissed] = useState(false);
  const playerName = player?.displayName ?? 'You';
  const isOver = game.status !== 'IN_PROGRESS';
  const isBotTurn = !isOver && game.currentTurn === 'P2';

  // Buddy (P2) draws after a short pause. Completing a box keeps the turn, so the
  // bot may draw again in a row.
  useEffect(() => {
    if (!isBotTurn) return;
    const timer = window.setTimeout(() => {
      setGame((current) => {
        if (current.status !== 'IN_PROGRESS' || current.currentTurn !== 'P2') return current;
        const line = chooseBotLine(current);
        const result = drawLine(current, line, 'P2');
        if (!result.ok) return current;
        setLastLine(line);
        return result.state;
      });
    }, botDelayMs);
    return () => window.clearTimeout(timer);
  }, [isBotTurn, game]);

  function handleLine(line: number) {
    setGame((current) => {
      if (current.status !== 'IN_PROGRESS' || current.currentTurn !== 'P1') return current;
      const result = drawLine(current, line, 'P1');
      if (!result.ok) return current;
      setLastLine(line);
      return result.state;
    });
  }

  function restart() {
    setLastLine(null);
    setResultDismissed(false);
    setGame(createInitialGame());
  }

  const youWon = game.status === 'WON' && game.winner === 'P1';
  const buddyWon = game.status === 'WON' && game.winner === 'P2';
  const winnerName = youWon ? playerName : buddyWon ? 'Buddy' : null;
  const showResult = isOver && !resultDismissed;

  return (
    <main className="pd-game pd-game--dots-and-boxes bp-page px-5 py-6 sm:px-8 sm:py-8">
      <div className="bp-enter mx-auto w-full max-w-lg">
        <div className="flex items-center justify-between gap-4">
          <Link to="/play/dots-and-boxes" className="bp-link">
            <span aria-hidden="true">←</span>
            Modes
          </Link>
          <span className="bp-badge bp-badge-teal">Single Player</span>
        </div>

        <header className="mt-5 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#5eead4]">BuddyPlay</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-[var(--color-bp-text)] sm:text-4xl">
            Dots &amp; Boxes
          </h1>
        <div className="mt-3 flex justify-center"><SoundToggle /></div>
        </header>

        <section className="mt-6 grid grid-cols-2 gap-3" aria-label="Players">
          <PlayerCard
            name={playerName}
            mark="P1"
            accent="teal"
            subtitle={`You · ${game.score.P1} boxes`}
            active={!isOver && game.currentTurn === 'P1'}
            status="online"
          />
          <PlayerCard
            name="Buddy"
            mark="P2"
            subtitle={`Computer · ${game.score.P2} boxes`}
            active={!isOver && game.currentTurn === 'P2'}
            status="neutral"
          />
        </section>

        <div className="mt-5" role="status" aria-live="polite" aria-atomic="true">
          {isOver ? null : (
            <GameStatus
              tone="turn"
              heading={game.currentTurn === 'P1' ? 'Your turn' : 'Buddy is drawing…'}
              detail={
                game.currentTurn === 'P1'
                  ? 'Draw a line. Close a box to keep your turn.'
                  : 'Buddy is choosing a line.'
              }
            />
          )}
        </div>

        <div className="mt-5">
          <DotsBoard
            lines={game.lines}
            owners={game.owners}
            lastLine={lastLine}
            disabled={isOver || game.currentTurn !== 'P1'}
            onLine={handleLine}
          />
        </div>

        <div className="mt-6 space-y-3">
          {isOver ? (
            <Button type="button" variant="secondary" onClick={() => setResultDismissed(false)} className="w-full">
              See result
            </Button>
          ) : (
            <Button type="button" variant="secondary" onClick={restart} className="w-full">
              Restart round
            </Button>
          )}
          <Link to="/play/dots-and-boxes" className="bp-button bp-button-secondary w-full">
            Change mode
          </Link>
        </div>

        <MatchResultDialog open={showResult} label="Round result" onClose={() => setResultDismissed(true)}>
          <VictoryCelebration
            winnerName={winnerName}
            isViewerWinner={youWon}
            accent="teal"
            subtitle={
              youWon
                ? 'You claimed more boxes. Sharp lines.'
                : buddyWon
                  ? 'Buddy claimed more boxes this time.'
                  : 'Equal boxes. Evenly matched.'
            }
          />
          <div className="mt-4 space-y-2.5">
            <Button type="button" onClick={restart} className="w-full">
              Play again
              <span aria-hidden="true">↻</span>
            </Button>
            <div className="grid grid-cols-2 gap-2.5">
              <Link to="/play/dots-and-boxes" className="bp-button bp-button-secondary w-full">
                Change mode
              </Link>
              <Button type="button" variant="secondary" onClick={() => setResultDismissed(true)} className="w-full">
                View board
              </Button>
            </div>
          </div>
        </MatchResultDialog>
      </div>
    </main>
  );
}
