type LoadingStateProps = {
  label?: string;
};

export function LoadingState({ label = 'Loading…' }: LoadingStateProps) {
  return (
    <div
      role="status"
      className="flex min-h-40 flex-col items-center justify-center gap-3 text-slate-600"
    >
      <span
        aria-hidden="true"
        className="size-7 animate-spin rounded-full border-2 border-indigo-600 border-r-transparent motion-reduce:animate-none"
      />
      <span className="text-sm">{label}</span>
    </div>
  );
}
