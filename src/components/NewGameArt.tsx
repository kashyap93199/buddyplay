// Illustrations for the game selection cards. Inline SVG so they load offline.
type ArtProps = { className?: string };

export function MemoryMatchArt({ className = '' }: ArtProps) {
  return (
    <svg viewBox="0 0 200 180" className={className} role="img" aria-label="Memory Match cards">
      <defs>
        <linearGradient id="mm-back" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#4c1d95" />
        </linearGradient>
      </defs>
      <g transform="rotate(-12 60 92)">
        <rect x="22" y="36" width="70" height="98" rx="12" fill="url(#mm-back)" stroke="#c4b5fd" strokeWidth="3" />
        <text x="57" y="98" textAnchor="middle" fontSize="30" fill="#ddd6fe">✦</text>
      </g>
      <g transform="rotate(10 140 92)">
        <rect x="108" y="36" width="70" height="98" rx="12" fill="#fff7ed" stroke="#fb923c" strokeWidth="3" />
        <text x="143" y="104" textAnchor="middle" fontSize="40">🚀</text>
      </g>
      <circle cx="170" cy="28" r="9" fill="#facc15" />
      <circle cx="30" cy="150" r="6" fill="#2dd4bf" />
    </svg>
  );
}

export function DotsAndBoxesArt({ className = '' }: ArtProps) {
  const dots = [];
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      dots.push(
        <circle key={`d-${r}-${c}`} cx={40 + c * 40} cy={30 + r * 40} r="5" fill="#e6fffb" />,
      );
    }
  }
  return (
    <svg viewBox="0 0 200 180" className={className} role="img" aria-label="Dots and Boxes board">
      <rect x="0" y="0" width="200" height="180" rx="18" fill="transparent" />
      <rect x="40" y="30" width="40" height="40" rx="6" fill="rgb(45 212 191 / 0.45)" />
      <rect x="80" y="70" width="40" height="40" rx="6" fill="rgb(251 191 36 / 0.45)" />
      <line x1="40" y1="30" x2="120" y2="30" stroke="#2dd4bf" strokeWidth="6" strokeLinecap="round" />
      <line x1="40" y1="30" x2="40" y2="110" stroke="#2dd4bf" strokeWidth="6" strokeLinecap="round" />
      <line x1="80" y1="70" x2="160" y2="70" stroke="#fbbf24" strokeWidth="6" strokeLinecap="round" />
      <line x1="120" y1="30" x2="120" y2="110" stroke="#2dd4bf" strokeWidth="6" strokeLinecap="round" />
      <line x1="80" y1="70" x2="80" y2="150" stroke="#fbbf24" strokeWidth="6" strokeLinecap="round" />
      <line x1="40" y1="110" x2="120" y2="110" stroke="#2dd4bf" strokeWidth="6" strokeLinecap="round" />
      {dots}
    </svg>
  );
}

export function StonePaperScissorsArt({ className = '' }: ArtProps) {
  return (
    <svg viewBox="0 0 200 180" className={className} role="img" aria-label="Stone, paper, and scissors hands">
      <circle cx="54" cy="92" r="40" fill="#431407" stroke="#fb923c" strokeWidth="3" />
      <circle cx="146" cy="92" r="40" fill="#431407" stroke="#fb923c" strokeWidth="3" />
      <circle cx="100" cy="46" r="26" fill="#7c2d12" stroke="#fdba74" strokeWidth="3" />
      <text x="54" y="106" textAnchor="middle" fontSize="44">✊</text>
      <text x="146" y="106" textAnchor="middle" fontSize="44">✌️</text>
      <text x="100" y="60" textAnchor="middle" fontSize="28">✋</text>
    </svg>
  );
}
