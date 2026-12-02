type LoadingStateProps = {
  label?: string;
};

export function LoadingState({ label = 'Loading…' }: LoadingStateProps) {
  return (
    <div
      role="status"
      className="flex min-h-40 flex-col items-center justify-center gap-4 text-[var(--color-bp-muted)]"
    >
      <span className="relative flex size-10 items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute inset-0 animate-spin rounded-full border-2 border-[rgb(121_87_255/0.18)] border-t-[var(--color-bp-primary)] motion-reduce:animate-none"
        />
        <span
          aria-hidden="true"
          className="size-2 rounded-full bg-[var(--color-bp-cyan)] shadow-[0_0_14px_rgb(54_200_255/0.65)]"
        />
      </span>
      <span className="text-sm font-medium">{label}</span>
    </div>
  );
}