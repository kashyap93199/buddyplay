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

function markClass(cell: Mark | null): string {
  if (cell === 'X') return 'bp-cell-x';
  if (cell === 'O') return 'bp-cell-o';
  return '';
}

export function TicTacToeBoard({
  board,
  disabled,
  winningLine,
  onMove,
}: TicTacToeBoardProps) {
  return (
    <div
      role="group"
      aria-label="Tic-Tac-Toe board"
      className="bp-board"
    >
      {board.map((cell, index) => {
        const isWinningCell = winningLine?.includes(index) ?? false;
        const row = Math.floor(index / 3) + 1;
        const column = (index % 3) + 1;

        return (
          <button
            key={index}
            type="button"
            aria-label={`${cellLabels[index]}, row ${row}, column ${column}${
              cell ? `, ${cell}` : ', empty'
            }`}
            disabled={disabled || cell !== null}
            onClick={() => onMove(index)}
            className={`bp-cell ${markClass(cell)} ${
              isWinningCell ? 'bp-cell-winning' : ''
            }`}
          >
            {cell ? (
              <span
                aria-hidden="true"
                className={`bp-mark ${
                  cell === 'X' ? 'bp-mark-x' : 'bp-mark-o'
                }`}
              >
                {cell}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}