import type { ReactNode } from 'react';

// X and O for tic-tac-toe; R (red) and Y (yellow) for Connect Four; P1 and P2
// for the newer games, which use the game's accent colour for P1.
export type PlayerMark = 'X' | 'O' | 'R' | 'Y' | 'P1' | 'P2';
export type PlayerAccent = 'violet' | 'teal' | 'orange' | 'rose';

const accentTextClass: Record<PlayerAccent, string> = {
  violet: 'text-[#a78bfa] drop-shadow-[0_0_14px_rgb(121_87_255/0.25)]',
  teal: 'text-[#2dd4bf] drop-shadow-[0_0_14px_rgb(45_212_191/0.3)]',
  orange: 'text-[#fb923c] drop-shadow-[0_0_14px_rgb(251_146_60/0.3)]',
  rose: 'text-[#ff5d6c] drop-shadow-[0_0_14px_rgb(255_61_90/0.3)]',
};

function markTextClass(mark: PlayerMark, accent?: PlayerAccent): string {
  if (mark === 'P1' && accent) return accentTextClass[accent];
  if (mark === 'P2') return 'text-[#fbbf24] drop-shadow-[0_0_14px_rgb(251_191_36/0.3)]';
  switch (mark) {
    case 'X':
      return 'text-[#a78bfa] drop-shadow-[0_0_14px_rgb(121_87_255/0.25)]';
    case 'R':
      return 'text-[#ff5d6c] drop-shadow-[0_0_14px_rgb(255_61_90/0.3)]';
    case 'Y':
      return 'text-[#ffd23f] drop-shadow-[0_0_14px_rgb(255_210_63/0.3)]';
    default:
      return 'text-[var(--color-bp-cyan)] drop-shadow-[0_0_14px_rgb(54_200_255/0.2)]';
  }
}

type PlayerCardProps = {
  name: string;
  mark: PlayerMark;
  subtitle?: string;
  active?: boolean;
  status?: 'online' | 'offline' | 'neutral';
  align?: 'left' | 'center';
  trailing?: ReactNode;
  accent?: PlayerAccent;
};

export function PlayerCard({
  name,
  mark,
  subtitle,
  active = false,
  status = 'neutral',
  align = 'left',
  trailing,
  accent,
}: PlayerCardProps) {
  const initial = Array.from(name.trim())[0]?.toUpperCase() ?? 'B';

  return (
    <article
      aria-current={active ? 'true' : undefined}
      className={`bp-player-card ${
        active ? 'bp-player-card-active' : ''
      } ${align === 'center' ? 'text-center' : ''}`}
    >
      {active ? (
        <span className="absolute right-3 top-3 flex items-center gap-1.5 text-[0.62rem] font-bold uppercase tracking-[0.12em] text-[#c7b8ff]">
          <span
            aria-hidden="true"
            className="bp-live-dot size-1.5 rounded-full bg-[var(--color-bp-primary)]"
          />
          Turn
        </span>
      ) : null}

      <div
        className={`flex items-center gap-3 ${
          align === 'center' ? 'flex-col' : ''
        }`}
      >
        <span
          aria-hidden="true"
          className={`bp-avatar ${
            align === 'center' ? 'size-12 text-base' : 'size-11 text-sm'
          }`}
        >
          {initial}
        </span>
        <div className="min-w-0 flex-1">
          <div
            className={`flex items-center gap-2 ${
              align === 'center' ? 'justify-center' : ''
            }`}
          >
            <h2 className="truncate text-sm font-bold text-[var(--color-bp-text)] sm:text-base">
              {name}
            </h2>
            {status !== 'neutral' ? (
              <span
                role="img"
                aria-label={status === 'online' ? 'Online' : 'Offline'}
                className={`size-2 shrink-0 rounded-full ${
                  status === 'online'
                    ? 'bg-[var(--color-bp-success)] shadow-[0_0_10px_rgb(74_222_128/0.42)]'
                    : 'bg-[var(--color-bp-subtle)]'
                }`}
              />
            ) : null}
          </div>
          {subtitle ? (
            <p className="mt-1 truncate text-xs text-[var(--color-bp-subtle)]">
              {subtitle}
            </p>
          ) : null}
        </div>
        <span
          aria-hidden="true"
          className={`shrink-0 text-3xl font-extrabold sm:text-4xl ${markTextClass(
            mark,
            accent,
          )} ${align === 'center' ? 'absolute left-4 top-4 text-2xl' : ''}`}
        >
          {mark}
        </span>
      </div>
      {trailing ? <div className="mt-3">{trailing}</div> : null}
    </article>
  );
}

type GameStatusProps = {
  tone?: 'neutral' | 'turn' | 'success' | 'danger' | 'draw';
  heading: string;
  detail?: string;
  connection?: string;
};

export function GameStatus({
  tone = 'neutral',
  heading,
  detail,
  connection,
}: GameStatusProps) {
  const toneClass =
    tone === 'turn'
      ? 'bp-status-turn'
      : tone === 'success'
        ? 'bp-status-success'
        : tone === 'danger'
          ? 'bp-status-danger'
          : tone === 'draw'
            ? 'bp-status-draw'
            : '';

  return (
    <div className={`bp-status ${toneClass}`}>
      {connection ? (
        <p className="mb-1.5 flex items-center justify-center gap-2 text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-[var(--color-bp-subtle)]">
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${
              connection === 'Live'
                ? 'bg-[var(--color-bp-success)]'
                : 'bg-[var(--color-bp-warning)]'
            }`}
          />
          {connection}
        </p>
      ) : null}
      <p className="text-base font-bold text-[var(--color-bp-text)] sm:text-lg">
        {heading}
      </p>
      {detail ? (
        <p className="mt-1 text-sm text-[var(--color-bp-muted)]">{detail}</p>
      ) : null}
    </div>
  );
}

type PageHeaderProps = {
  title: string;
  eyebrow?: string;
  description?: string;
};

export function PageHeader({
  title,
  eyebrow,
  description,
}: PageHeaderProps) {
  return (
    <header className="text-center">
      <div className="mb-5 flex justify-center">
        <span className="bp-badge bp-badge-violet">
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-[var(--color-bp-primary)]"
          />
          BuddyPlay
        </span>
      </div>
      {eyebrow ? (
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-bp-subtle)]">
          {eyebrow}
        </p>
      ) : null}
      <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-[var(--color-bp-text)] sm:text-4xl">
        {title}
      </h1>
      {description ? (
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[var(--color-bp-muted)] sm:text-base">
          {description}
        </p>
      ) : null}
    </header>
  );
}

export function SectionHeading({
  title,
  action,
}: {
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--color-bp-subtle)]">
        {title}
      </h2>
      {action}
    </div>
  );
}

export function ConnectionPill({
  state,
  label,
}: {
  state: 'live' | 'connecting' | 'reconnecting' | 'offline' | 'error';
  label: string;
}) {
  const live = state === 'live';
  return (
    <span className="bp-badge">
      <span
        aria-hidden="true"
        className={`size-1.5 rounded-full ${
          live
            ? 'bg-[var(--color-bp-success)] shadow-[0_0_8px_rgb(74_222_128/0.5)]'
            : state === 'offline' || state === 'error'
              ? 'bg-[var(--color-bp-danger)]'
              : 'bg-[var(--color-bp-warning)]'
        }`}
      />
      {label}
    </span>
  );
}

export function InitialsAvatar({
  name,
  className = '',
}: {
  name: string;
  className?: string;
}) {
  const initial = Array.from(name.trim())[0]?.toUpperCase() ?? 'B';
  return (
    <span aria-hidden="true" className={`bp-avatar ${className}`}>
      {initial}
    </span>
  );
}

export function MarkSymbol({
  mark,
  className = '',
}: {
  mark: PlayerMark;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`font-extrabold ${markTextClass(mark).split(' ')[0]} ${className}`}
    >
      {mark}
    </span>
  );
}