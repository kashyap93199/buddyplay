import type { Board } from './engine';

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
      className="mx-auto grid w-full max-w-sm grid-cols-3 gap-2 rounded-xl bg-slate-200 p-2 sm:gap-3 sm:p-3"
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
            className={`flex aspect-square min-h-20 items-center justify-center rounded-lg border text-4xl font-extrabold transition-colors duration-150 sm:min-h-24 sm:text-5xl ${
              isWinningCell
                ? 'border-emerald-500 bg-emerald-100 text-emerald-800'
                : cell === 'X'
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : cell === 'O'
                    ? 'border-slate-300 bg-white text-slate-700'
                    : 'border-slate-300 bg-white text-slate-900 hover:border-indigo-400 hover:bg-indigo-50'
            } disabled:cursor-default`}
          >
            <span aria-hidden="true">{cell}</span>
          </button>
        );
      })}
    </div>
  );
}
