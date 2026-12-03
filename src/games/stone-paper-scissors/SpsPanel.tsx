import type { SpsBoard, SpsChoice, Seat } from '../../features/matches/types';

export const CHOICE_ART: Record<SpsChoice, { emoji: string; label: string }> = {
  stone: { emoji: '✊', label: 'Stone' },
  paper: { emoji: '✋', label: 'Paper' },
  scissors: { emoji: '✌️', label: 'Scissors' },
};

const CHOICES: readonly SpsChoice[] = ['stone', 'paper', 'scissors'];
export const SPS_WINS_NEEDED = 3;

type SpsPanelProps = {
  board: SpsBoard;
  // Which seat the viewer plays. Solo play uses P1.
  viewerSeat: Seat;
  viewerName: string;
  opponentName: string;
  disabled: boolean;
  onChoose: (choice: SpsChoice) => void;
};

export function SpsPanel({
  board,
  viewerSeat,
  viewerName,
  opponentName,
  disabled,
  onChoose,
}: SpsPanelProps) {
  const opponentSeat: Seat = viewerSeat === 'P1' ? 'P2' : 'P1';
  const myScore = board.score[viewerSeat];
  const theirScore = board.score[opponentSeat];
  const myPicked = board.pending[viewerSeat];
  const theirPicked = board.pending[opponentSeat];
  const lastRound = board.history.length > 0 ? board.history[board.history.length - 1] : null;
  const recent = board.history.slice(-5).reverse();

  function resultFor(round: { winner: Seat | null }): string {
    if (round.winner === null) return 'Tie. Play again.';
    return round.winner === viewerSeat ? 'You took the round.' : `${opponentName} took the round.`;
  }

  return (
    <div className="sps-panel space-y-5">
      <div className="sps-scoreboard grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-2xl p-4 text-center">
        <div className="min-w-0">
          <p className="truncate text-xs font-bold uppercase tracking-[0.14em] text-[#fdba74]">{viewerName}</p>
          <p className="sps-score text-4xl font-extrabold">{myScore}</p>
        </div>
        <div className="flex flex-col items-center">
          <span className="sps-vs text-xs font-extrabold tracking-[0.2em]">VS</span>
          <span className="mt-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-[var(--color-bp-subtle)]">
            Race to {SPS_WINS_NEEDED}
          </span>
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-bold uppercase tracking-[0.14em] text-[var(--color-bp-muted)]">{opponentName}</p>
          <p className="sps-score text-4xl font-extrabold">{theirScore}</p>
        </div>
      </div>

      <div className="space-y-2 text-center" aria-live="polite">
        {myPicked ? (
          <p className="text-sm font-bold text-[#fdba74]">
            Pick locked in. Waiting for {opponentName}…
          </p>
        ) : theirPicked ? (
          <p className="text-sm font-bold text-[var(--color-bp-text)]">
            {opponentName} has picked. Your move.
          </p>
        ) : (
          <p className="text-sm font-bold text-[var(--color-bp-text)]">Choose your move</p>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3" role="group" aria-label="Choose stone, paper, or scissors">
        {CHOICES.map((choice) => {
          const art = CHOICE_ART[choice];
          const locked = disabled || myPicked;
          return (
            <button
              key={choice}
              type="button"
              disabled={locked}
              onClick={() => onChoose(choice)}
              aria-label={art.label}
              className="sps-choice flex flex-col items-center justify-center gap-1 rounded-2xl px-2 py-4 sm:py-5"
            >
              <span aria-hidden="true" className="text-4xl sm:text-5xl">
                {art.emoji}
              </span>
              <span className="text-xs font-extrabold uppercase tracking-[0.12em] text-[var(--color-bp-text)]">
                {art.label}
              </span>
            </button>
          );
        })}
      </div>

      {lastRound ? (
        <div className="sps-last rounded-2xl p-4 text-center" aria-label="Last round">
          <p className="text-[0.65rem] font-bold uppercase tracking-[0.14em] text-[#fdba74]">Last round</p>
          <div className="mt-2 flex items-center justify-center gap-4">
            <span className="text-3xl" aria-label={`${viewerName}: ${CHOICE_ART[lastRound[viewerSeat]].label}`}>
              {CHOICE_ART[lastRound[viewerSeat]].emoji}
            </span>
            <span className="text-xs font-bold text-[var(--color-bp-subtle)]">vs</span>
            <span className="text-3xl" aria-label={`${opponentName}: ${CHOICE_ART[lastRound[opponentSeat]].label}`}>
              {CHOICE_ART[lastRound[opponentSeat]].emoji}
            </span>
          </div>
          <p className="mt-2 text-sm font-semibold text-[var(--color-bp-muted)]">{resultFor(lastRound)}</p>
          {recent.length > 1 ? (
            <ol className="mt-3 flex flex-wrap justify-center gap-1.5" aria-label="Recent rounds">
              {recent.slice(1).map((round, index) => (
                <li
                  key={`${board.history.length}-${index}`}
                  className={`sps-chip rounded-lg px-2 py-1 text-xs font-bold ${
                    round.winner === null
                      ? 'sps-chip-tie'
                      : round.winner === viewerSeat
                        ? 'sps-chip-win'
                        : 'sps-chip-loss'
                  }`}
                >
                  {CHOICE_ART[round[viewerSeat]].emoji} {CHOICE_ART[round[opponentSeat]].emoji}
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
