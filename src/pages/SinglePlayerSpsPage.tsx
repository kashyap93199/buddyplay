import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { GameStatus, PlayerCard } from '../components/PlayerCard';
import { VictoryCelebration } from '../components/VictoryCelebration';
import { MatchResultDialog } from '../components/MatchResultDialog';
import { usePlayer } from '../features/player/usePlayer';
import {
  choose,
  chooseBotChoice,
  createInitialGame,
  type GameState,
} from '../games/stone-paper-scissors/engine';
import { SpsPanel } from '../games/stone-paper-scissors/SpsPanel';
import type { SpsChoice } from '../features/matches/types';
import { singleSfx } from '../lib/sfxRules';
import { SoundToggle } from '../components/SoundToggle';
import { useSfxOnChange } from '../lib/useSfxOnChange';

const botDelayMs = 700;

export function SinglePlayerSpsPage() {
  const { player } = usePlayer();
  const [game, setGame] = useState<GameState>(() => createInitialGame());
  // Sounds for each board change (played after render, never inside a setter).
  useSfxOnChange(game, '', (a, b) => singleSfx('stone-paper-scissors', a, b, 'P1'));
  const [resultDismissed, setResultDismissed] = useState(false);
  const playerName = player?.displayName ?? 'You';
  const isOver = game.status !== 'IN_PROGRESS';
  // Buddy picks once the player has picked. Both picks are then resolved by the engine.
  const isBotPickPending = !isOver && game.pending.P1 !== null && game.pending.P2 === null;

  useEffect(() => {
    if (!isBotPickPending) return;
    const timer = window.setTimeout(() => {
      setGame((current) => {
        if (current.status !== 'IN_PROGRESS' || current.pending.P2 !== null) return current;
        const result = choose(current, 'P2', chooseBotChoice(current));
        return result.ok ? result.state : current;
      });
    }, botDelayMs);
    return () => window.clearTimeout(timer);
  }, [isBotPickPending, game]);

  function handleChoose(choice: SpsChoice) {
    setGame((current) => {
      if (current.status !== 'IN_PROGRESS' || current.pending.P1 !== null) return current;
      const result = choose(current, 'P1', choice);
      return result.ok ? result.state : current;
    });
  }

  function restart() {
    setResultDismissed(false);
    setGame(createInitialGame());
  }

  const youWon = game.status === 'WON' && game.winner === 'P1';
  const buddyWon = game.status === 'WON' && game.winner === 'P2';
  const winnerName = youWon ? playerName : buddyWon ? 'Buddy' : null;
  const showResult = isOver && !resultDismissed;

  // Solo board in the shape the panel expects (public state only).
  const board = {
    score: game.score,
    pending: { P1: game.pending.P1 !== null, P2: game.pending.P2 !== null },
    history: game.history,
  };

  return (
    <main className="pd-game pd-game--stone-paper-scissors bp-page px-5 py-6 sm:px-8 sm:py-8">
      <div className="bp-enter mx-auto w-full max-w-lg">
        <div className="flex items-center justify-between gap-4">
          <Link to="/play/stone-paper-scissors" className="bp-link">
            <span aria-hidden="true">←</span>
            Modes
          </Link>
          <span className="bp-badge bp-badge-orange">Single Player</span>
        </div>

        <header className="mt-5 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#fdba74]">BuddyPlay</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-[var(--color-bp-text)] sm:text-4xl">
            Stone Paper Scissors
          </h1>
        <div className="mt-3 flex justify-center"><SoundToggle /></div>
        </header>

        <section className="mt-6 grid grid-cols-2 gap-3" aria-label="Players">
          <PlayerCard
            name={playerName}
            mark="P1"
            accent="orange"
            subtitle="You"
            active={!isOver && game.pending.P1 === null}
            status="online"
          />
          <PlayerCard
            name="Buddy"
            mark="P2"
            subtitle="Computer"
            active={!isOver && game.pending.P2 === null && game.pending.P1 !== null}
            status="neutral"
          />
        </section>

        <div className="mt-5" role="status" aria-live="polite" aria-atomic="true">
          {isOver ? null : (
            <GameStatus
              tone="turn"
              heading={game.pending.P1 !== null ? 'Waiting for Buddy' : 'Your pick'}
              detail="Choose stone, paper, or scissors. Ties are played again."
            />
          )}
        </div>

        <div className="mt-5">
          <SpsPanel
            board={board}
            viewerSeat="P1"
            viewerName={playerName}
            opponentName="Buddy"
            disabled={isOver}
            onChoose={handleChoose}
          />
        </div>

        <div className="mt-6 space-y-3">
          {isOver ? (
            <Button type="button" variant="secondary" onClick={() => setResultDismissed(false)} className="w-full">
              See result
            </Button>
          ) : (
            <Button type="button" variant="secondary" onClick={restart} className="w-full">
              Restart match
            </Button>
          )}
          <Link to="/play/stone-paper-scissors" className="bp-button bp-button-secondary w-full">
            Change mode
          </Link>
        </div>

        <MatchResultDialog open={showResult} label="Match result" onClose={() => setResultDismissed(true)}>
          <VictoryCelebration
            winnerName={winnerName}
            isViewerWinner={youWon}
            accent="orange"
            subtitle={`Final score ${game.score.P1} to ${game.score.P2}.`}
          />
          <div className="mt-4 space-y-2.5">
            <Button type="button" onClick={restart} className="w-full">
              Play again
              <span aria-hidden="true">↻</span>
            </Button>
            <div className="grid grid-cols-2 gap-2.5">
              <Link to="/play/stone-paper-scissors" className="bp-button bp-button-secondary w-full">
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
