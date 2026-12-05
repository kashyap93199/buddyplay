import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { GameStatus, PlayerCard } from '../components/PlayerCard';
import { VictoryCelebration } from '../components/VictoryCelebration';
import { MatchResultDialog } from '../components/MatchResultDialog';
import { usePlayer } from '../features/player/usePlayer';
import {
  chooseBotFlip,
  createInitialGame,
  flipCard,
  rememberReveals,
  visibleSymbols,
  type BotMemory,
  type GameState,
} from '../games/memory-match/engine';
import { MemoryBoard } from '../games/memory-match/MemoryBoard';
import { singleSfx } from '../lib/sfxRules';
import { SoundToggle } from '../components/SoundToggle';
import { useSfxOnChange } from '../lib/useSfxOnChange';

const botDelayMs = 900;

function newSeed(): number {
  return Math.floor(Math.random() * 0x7fffffff);
}

export function SinglePlayerMemoryPage() {
  const { player } = usePlayer();
  const [game, setGame] = useState<GameState>(() => createInitialGame(newSeed()));
  // Sounds for each board change (played after render, never inside a setter).
  useSfxOnChange(game, '', (a, b) => singleSfx('memory-match', a, b, 'P1'));
  // What Buddy has seen so far. A ref, so the bot's timer always reads the latest value.
  const memoryRef = useRef<BotMemory>(new Map());
  const [resultDismissed, setResultDismissed] = useState(false);
  const playerName = player?.displayName ?? 'You';
  const isOver = game.status !== 'IN_PROGRESS';
  const isBotTurn = !isOver && game.currentTurn === 'P2';

  // Buddy (P2) flips after a short pause. The pause also lets the player read a mismatch.
  useEffect(() => {
    if (!isBotTurn) return;
    const timer = window.setTimeout(() => {
      // Read the current game outside the state updater, so the memory ref is never mutated inside it.
      if (game.status !== 'IN_PROGRESS' || game.currentTurn !== 'P2') return;
      const index = chooseBotFlip(game, memoryRef.current);
      const result = flipCard(game, index, 'P2');
      if (!result.ok) return;
      memoryRef.current = rememberReveals(memoryRef.current, result.state);
      setGame(result.state);
    }, botDelayMs);
    return () => window.clearTimeout(timer);
  }, [isBotTurn, game]);

  function handleFlip(index: number) {
    if (game.status !== 'IN_PROGRESS' || game.currentTurn !== 'P1') return;
    const result = flipCard(game, index, 'P1');
    if (!result.ok) return;
    memoryRef.current = rememberReveals(memoryRef.current, result.state);
    setGame(result.state);
  }

  function restart() {
    memoryRef.current = new Map();
    setResultDismissed(false);
    setGame(createInitialGame(newSeed()));
  }

  const youWon = game.status === 'WON' && game.winner === 'P1';
  const buddyWon = game.status === 'WON' && game.winner === 'P2';
  const winnerName = youWon ? playerName : buddyWon ? 'Buddy' : null;
  const showResult = isOver && !resultDismissed;
  const symbols = visibleSymbols(game);

  return (
    <main className="pd-game pd-game--memory-match bp-page px-5 py-6 sm:px-8 sm:py-8">
      <div className="bp-enter mx-auto w-full max-w-lg">
        <div className="flex items-center justify-between gap-4">
          <Link to="/play/memory-match" className="bp-link">
            <span aria-hidden="true">←</span>
            Modes
          </Link>
          <span className="bp-badge bp-badge-violet">Single Player</span>
        </div>

        <header className="mt-5 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#b8a5ff]">BuddyPlay</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-[var(--color-bp-text)] sm:text-4xl">
            Memory Match
          </h1>
        <div className="mt-3 flex justify-center"><SoundToggle /></div>
        </header>

        <section className="mt-6 grid grid-cols-2 gap-3" aria-label="Players">
          <PlayerCard
            name={playerName}
            mark="P1"
            accent="violet"
            subtitle={`You · ${game.score.P1} pairs`}
            active={!isOver && game.currentTurn === 'P1'}
            status="online"
          />
          <PlayerCard
            name="Buddy"
            mark="P2"
            subtitle={`Computer · ${game.score.P2} pairs`}
            active={!isOver && game.currentTurn === 'P2'}
            status="neutral"
          />
        </section>

        <div className="mt-5" role="status" aria-live="polite" aria-atomic="true">
          {isOver ? null : (
            <GameStatus
              tone="turn"
              heading={game.currentTurn === 'P1' ? 'Your turn' : 'Buddy is flipping…'}
              detail={
                game.currentTurn === 'P1'
                  ? 'Flip two cards. A match keeps your turn.'
                  : 'Buddy is looking for a pair.'
              }
            />
          )}
        </div>

        <div className="mt-5">
          <MemoryBoard
            symbols={symbols}
            matched={game.matched}
            disabled={isOver || game.currentTurn !== 'P1'}
            onFlip={handleFlip}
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
          <Link to="/play/memory-match" className="bp-button bp-button-secondary w-full">
            Change mode
          </Link>
        </div>

        <MatchResultDialog open={showResult} label="Round result" onClose={() => setResultDismissed(true)}>
          <VictoryCelebration
            winnerName={winnerName}
            isViewerWinner={youWon}
            accent="violet"
            subtitle={
              youWon
                ? 'You found more pairs. Sharp memory.'
                : buddyWon
                  ? 'Buddy found more pairs this time.'
                  : 'Equal pairs. Evenly matched.'
            }
          />
          <div className="mt-4 space-y-2.5">
            <Button type="button" onClick={restart} className="w-full">
              Play again
              <span aria-hidden="true">↻</span>
            </Button>
            <div className="grid grid-cols-2 gap-2.5">
              <Link to="/play/memory-match" className="bp-button bp-button-secondary w-full">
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
