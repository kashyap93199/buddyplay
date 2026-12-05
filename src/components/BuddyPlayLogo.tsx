type BuddyPlayLogoProps = {
  compact?: boolean;
  className?: string;
};

export function BuddyPlayMark({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={`bp-brand-mark ${className}`}
      fill="none"
      viewBox="0 0 44 44"
    >
      <rect
        fill="url(#bp-mark-bg)"
        height="42"
        rx="13"
        stroke="url(#bp-mark-border)"
        width="42"
        x="1"
        y="1"
      />
      <path
        d="M12 12L22 22L32 12M12 32L22 22L32 32"
        stroke="url(#bp-mark-x)"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="3.2"
      />
      <path
        d="M12 22H32"
        stroke="#36C8FF"
        strokeLinecap="round"
        strokeWidth="2.4"
      />
      <defs>
        <linearGradient
          gradientUnits="userSpaceOnUse"
          id="bp-mark-bg"
          x1="5"
          x2="39"
          y1="4"
          y2="41"
        >
          <stop stopColor="#19233A" />
          <stop offset="1" stopColor="#0D1221" />
        </linearGradient>
        <linearGradient
          gradientUnits="userSpaceOnUse"
          id="bp-mark-border"
          x1="6"
          x2="37"
          y1="4"
          y2="40"
        >
          <stop stopColor="#7957FF" stopOpacity="0.65" />
          <stop offset="1" stopColor="#36C8FF" stopOpacity="0.22" />
        </linearGradient>
        <linearGradient
          gradientUnits="userSpaceOnUse"
          id="bp-mark-x"
          x1="12"
          x2="32"
          y1="12"
          y2="32"
        >
          <stop stopColor="#A78BFA" />
          <stop offset="1" stopColor="#7957FF" />
        </linearGradient>
      </defs>
    </svg>
  );
}

// Wordmark logo: "BuddyPlay" in large type, with the "Play" half in a gradient.
// Used on every page header, replacing the X-O mark.
export function BuddyPlayLogo({
  compact = false,
  className = '',
}: BuddyPlayLogoProps) {
  return (
    <span className={`inline-flex flex-col items-start ${className}`}>
      <span
        className={`font-extrabold leading-none tracking-[-0.045em] ${
          compact ? 'text-xl' : 'text-3xl sm:text-4xl'
        }`}
      >
        <span className="bp-wordmark-buddy text-[var(--color-bp-text)]">Buddy</span>
        <span className="bp-wordmark-play">Play</span>
      </span>
      {!compact ? (
        <span className="mt-1.5 text-[0.62rem] font-semibold uppercase tracking-[0.18em] text-[var(--color-bp-subtle)]">
          Play together
        </span>
      ) : null}
    </span>
  );
}

export function TicTacToeArt({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`bp-game-art relative grid grid-cols-3 gap-1.5 overflow-hidden rounded-2xl p-3 ${className}`}
    >
      <span className="absolute -right-8 -top-8 size-24 rounded-full bg-[var(--color-bp-primary)] opacity-[0.08] blur-2xl" />
      <span className="absolute -bottom-8 -left-8 size-24 rounded-full bg-[var(--color-bp-cyan)] opacity-[0.06] blur-2xl" />
      {[
        'X',
        '',
        'O',
        '',
        'X',
        '',
        'O',
        '',
        'X',
      ].map((mark, index) => (
        <span
          key={index}
          className={`relative flex aspect-square items-center justify-center rounded-lg border text-xl font-extrabold sm:text-2xl ${
            mark === 'X'
              ? 'border-[rgb(121_87_255/0.3)] bg-[rgb(121_87_255/0.12)] text-[#b8a5ff]'
              : mark === 'O'
                ? 'border-[rgb(54_200_255/0.24)] bg-[rgb(54_200_255/0.08)] text-[var(--color-bp-cyan)]'
                : 'border-[rgb(148_163_184/0.08)] bg-[rgb(8_11_22/0.36)]'
          }`}
        >
          {mark}
        </span>
      ))}
    </div>
  );
}