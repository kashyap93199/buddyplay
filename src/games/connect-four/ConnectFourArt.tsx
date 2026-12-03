// Decorative artwork for the game list and the game page. Hidden from assistive tech.
export function ConnectFourArt({ className = '' }: { className?: string }) {
  const pattern = [
    '', 'R', 'Y', '', '', '', '',
    '', 'Y', 'R', '', '', '', '',
    '', 'R', 'R', 'Y', '', '', '',
    'Y', 'R', 'Y', 'R', '', '', '',
  ];
  return (
    <div
      aria-hidden="true"
      className={`bp-game-art bp-c4-art relative grid grid-cols-7 gap-1 overflow-hidden rounded-2xl p-3 ${className}`}
    >
      {pattern.map((cell, index) => (
        <span
          key={index}
          className={`aspect-square rounded-full ${
            cell === 'R'
              ? 'bg-gradient-to-b from-[#ff5d6c] to-[#c81d3a]'
              : cell === 'Y'
                ? 'bg-gradient-to-b from-[#ffe066] to-[#f5a623]'
                : 'bg-[rgb(8_11_22/0.55)]'
          }`}
        />
      ))}
    </div>
  );
}
