// Card faces for the 8 pairs. Emoji keep the board readable without images.
export const MEMORY_SYMBOLS = ['🚀', '🌟', '🍀', '🎈', '🦊', '🐙', '🎲', '🔥'] as const;

type MemoryBoardProps = {
  // Public state only: null means a face-down card.
  symbols: readonly (number | null)[];
  matched: readonly boolean[];
  disabled: boolean;
  onFlip: (index: number) => void;
};

// The board renders its own dark play stage, shared by Solo and Multiplayer.
export function MemoryBoard({ symbols, matched, disabled, onFlip }: MemoryBoardProps) {
  return (
    <div className="pd-stage pd-stage--memory">
      <div className="pd-mem-grid" role="grid" aria-label="Memory cards">
        {symbols.map((symbol, index) => {
          const isMatched = matched[index];
          const isFaceUp = symbol !== null;
          const isOpen = isFaceUp || isMatched;
          const canFlip = !disabled && !isOpen;
          const label = isMatched
            ? `Card ${index + 1}, matched`
            : isFaceUp
              ? `Card ${index + 1}, ${MEMORY_SYMBOLS[symbol]}`
              : `Card ${index + 1}, face down`;

          const cardClass = [
            'pd-mem-card',
            isOpen ? 'pd-mem-card--open' : '',
            isMatched ? 'pd-mem-card--matched' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <button
              key={index}
              type="button"
              role="gridcell"
              aria-label={label}
              disabled={!canFlip}
              onClick={() => onFlip(index)}
              className={cardClass}
            >
              <span className="pd-mem-scene" aria-hidden="true">
                <span className="pd-mem-inner">
                  <span className="pd-mem-back">✦</span>
                  <span className="pd-mem-face">
                    {isOpen && symbol !== null ? MEMORY_SYMBOLS[symbol] : isMatched ? '✓' : ''}
                  </span>
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
