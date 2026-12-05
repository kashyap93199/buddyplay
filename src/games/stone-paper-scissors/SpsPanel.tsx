import type { SpsBoard, SpsChoice, Seat } from '../../features/matches/types';

export const CHOICE_ART: Record<SpsChoice, { emoji: string; label: string }> = {
  stone: { emoji: '✊', label: 'Stone' },
  paper: { emoji: '✋', label: 'Paper' },
  scissors: { emoji: '✌️', label: 'Scissors' },
};

// 3D hand art for each choice (WebP, in public/art).
const CHOICE_IMAGE: Record<SpsChoice, string> = {
  stone: '/art/sps-rock.webp',
  paper: '/art/sps-paper.webp',
  scissors: '/art/sps-scissors.webp',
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
    <div className="pd-sps">
      <div className="pd-sps-score">
        <div className="min-w-0">
          <p className="pd-sps-name pd-sps-name--you">{viewerName}</p>
          <p className="pd-sps-num">{myScore}</p>
        </div>
        <div className="flex flex-col items-center">
          <span className="pd-sps-vs">VS</span>
          <span className="pd-sps-race">Race to {SPS_WINS_NEEDED}</span>
        </div>
        <div className="min-w-0">
          <p className="pd-sps-name pd-sps-name--them">{opponentName}</p>
          <p className="pd-sps-num">{theirScore}</p>
        </div>
      </div>

      <div className="pd-sps-status" aria-live="polite">
        {myPicked ? (
          <p>Pick locked in. Waiting for {opponentName}…</p>
        ) : theirPicked ? (
          <p>{opponentName} has picked. Your move.</p>
        ) : (
          <p>Choose your move</p>
        )}
      </div>

      <div className="pd-sps-choices" role="group" aria-label="Choose stone, paper, or scissors">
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
              className={`pd-sps-choice pd-sps-choice--${choice}`}
            >
              <img className="pd-sps-img" src={CHOICE_IMAGE[choice]} alt="" aria-hidden="true" decoding="async" width={900} height={900} />
              <span className="pd-sps-label">{art.label}</span>
            </button>
          );
        })}
      </div>

      {lastRound ? (
        <div className="pd-sps-last" aria-label="Last round">
          <p className="pd-sps-kicker">Last round</p>
          <div className="mt-2 flex items-center justify-center gap-4">
            <img
              className="pd-sps-thumb"
              src={CHOICE_IMAGE[lastRound[viewerSeat]]}
              alt={`${viewerName}: ${CHOICE_ART[lastRound[viewerSeat]].label}`}
              width={64}
              height={64}
            />
            <span className="pd-sps-vs-small">vs</span>
            <img
              className="pd-sps-thumb"
              src={CHOICE_IMAGE[lastRound[opponentSeat]]}
              alt={`${opponentName}: ${CHOICE_ART[lastRound[opponentSeat]].label}`}
              width={64}
              height={64}
            />
          </div>
          <p className="mt-2 text-sm font-semibold">{resultFor(lastRound)}</p>
          {recent.length > 1 ? (
            <ol className="mt-3 flex flex-wrap justify-center gap-1.5" aria-label="Recent rounds">
              {recent.slice(1).map((round, index) => (
                <li
                  key={`${board.history.length}-${index}`}
                  className={`pd-sps-chip ${
                    round.winner === null
                      ? 'pd-sps-chip--tie'
                      : round.winner === viewerSeat
                        ? 'pd-sps-chip--win'
                        : 'pd-sps-chip--loss'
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
