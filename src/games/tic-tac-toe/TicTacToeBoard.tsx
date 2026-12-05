import type { Board, Mark } from './engine';

type TicTacToeBoardProps = {
  board: Board;
  disabled: boolean;
  winningLine: readonly number[] | null;
  onMove: (index: number) => void;
};

const cellLabels = [
  'top left',
  'top center',
  'top right',
  'middle left',
  'center',
  'middle right',
  'bottom left',
  'bottom center',
  'bottom right',
];

function MarkGlyph({ mark }: { mark: Mark }) {
  if (mark === 'X') {
    return (
      <svg className="pd-ttt-mark" viewBox="0 0 100 100" aria-hidden="true">
        <path
          d="M20 20 L80 80 M80 20 L20 80"
          fill="none"
          stroke="#ff7848"
          strokeWidth="17"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg className="pd-ttt-mark" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="31" fill="none" stroke="#2457e8" strokeWidth="17" />
    </svg>
  );
}

// The board is shared by Solo and Multiplayer. It renders its own dark play stage.
export function TicTacToeBoard({
  board,
  disabled,
  winningLine,
  onMove,
}: TicTacToeBoardProps) {
  return (
    <div className="pd-stage pd-stage--ttt">
      <div role="group" aria-label="Tic-Tac-Toe board" className="pd-ttt-board">
        {board.map((cell, index) => {
          const isWinningCell = winningLine?.includes(index) ?? false;
          const row = Math.floor(index / 3) + 1;
          const column = (index % 3) + 1;
          const stateClass = isWinningCell
            ? 'pd-ttt-cell--win'
            : cell
              ? 'pd-ttt-cell--filled'
              : 'pd-ttt-cell--empty';

          return (
            <button
              key={index}
              type="button"
              aria-label={`${cellLabels[index]}, row ${row}, column ${column}${
                cell ? `, ${cell}` : ', empty'
              }`}
              disabled={disabled || cell !== null}
              onClick={() => onMove(index)}
              className={`pd-ttt-cell ${stateClass}`}
            >
              {cell ? <MarkGlyph mark={cell} /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
