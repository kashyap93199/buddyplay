import { availableColumns, COLUMNS, ROWS, type Board } from './engine';

type ConnectFourBoardProps = {
  board: Board;
  disabled: boolean;
  winningLine: readonly number[] | null;
  onMove: (column: number) => void;
};

const columnLabels = [
  'column 1',
  'column 2',
  'column 3',
  'column 4',
  'column 5',
  'column 6',
  'column 7',
];

// 7 columns by 6 rows. Clicking a column drops a disc into its lowest empty slot.
// Row 0 is the top of the board, matching the engine's cell indexes.
export function ConnectFourBoard({
  board,
  disabled,
  winningLine,
  onMove,
}: ConnectFourBoardProps) {
  const open = new Set(availableColumns(board));
  const winning = new Set(winningLine ?? []);

  return (
    <div className="bp-c4" role="group" aria-label="Connect Four board">
      <div className="bp-c4-drop-row">
        {columnLabels.map((label, column) => {
          const canDrop = !disabled && open.has(column);
          return (
            <button
              key={label}
              type="button"
              className="bp-c4-drop"
              disabled={!canDrop}
              aria-label={`Drop a disc in ${label}`}
              onClick={() => onMove(column)}
            >
              <span aria-hidden="true">▼</span>
            </button>
          );
        })}
      </div>

      <div className="bp-c4-frame">
        {Array.from({ length: ROWS }, (_, row) =>
          Array.from({ length: COLUMNS }, (_, column) => {
            const index = row * COLUMNS + column;
            const disc = board[index];
            const classes = ['bp-c4-slot'];
            if (disc === 'R') classes.push('bp-c4-red');
            if (disc === 'Y') classes.push('bp-c4-yellow');
            if (winning.has(index)) classes.push('bp-c4-win');
            return (
              <span
                key={index}
                className={classes.join(' ')}
                role="presentation"
                data-cell={index}
                aria-label={
                  disc === 'R'
                    ? 'Red disc'
                    : disc === 'Y'
                      ? 'Yellow disc'
                      : 'Empty slot'
                }
              />
            );
          }),
        )}
      </div>
    </div>
  );
}
