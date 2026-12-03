import type { CSSProperties } from 'react';

// Card faces for the 8 pairs. Emoji keep the board readable without images.
export const MEMORY_SYMBOLS = ['🚀', '🌟', '🍀', '🎈', '🦊', '🐙', '🎲', '🔥'] as const;

type MemoryBoardProps = {
  // Public state only: null means a face-down card.
  symbols: readonly (number | null)[];
  matched: readonly boolean[];
  disabled: boolean;
  onFlip: (index: number) => void;
};

export function MemoryBoard({ symbols, matched, disabled, onFlip }: MemoryBoardProps) {
  return (
    <div
      className="memory-board grid grid-cols-4 gap-2.5 sm:gap-3"
      role="grid"
      aria-label="Memory cards"
    >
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

        return (
          <button
            key={index}
            type="button"
            role="gridcell"
            aria-label={label}
            disabled={!canFlip}
            onClick={() => onFlip(index)}
            className={`memory-card ${isOpen ? 'memory-card-open' : ''} ${
              isMatched ? 'memory-card-matched' : ''
            }`}
            style={{ '--card-delay': `${(index % 4) * 40}ms` } as CSSProperties}
          >
            <span className="memory-card-inner">
              <span className="memory-card-back" aria-hidden="true">
                <span className="memory-card-spark">✦</span>
              </span>
              <span className="memory-card-face" aria-hidden="true">
                {isOpen && symbol !== null ? MEMORY_SYMBOLS[symbol] : isMatched ? '✓' : ''}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
