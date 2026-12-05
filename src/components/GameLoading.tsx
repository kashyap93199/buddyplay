// Loading screen for game flows. Bouncing game tokens in the district palette.
type GameLoadingProps = {
  label?: string;
};

export function GameLoading({ label = 'Loading…' }: GameLoadingProps) {
  return (
    <div role="status" className="pd-loader">
      <div className="pd-loader-tokens" aria-hidden="true">
        <span className="pd-token pd-token--tangerine" />
        <span className="pd-token pd-token--blue" />
        <span className="pd-token pd-token--lemon" />
        <span className="pd-token pd-token--mint" />
      </div>
      <p className="pd-loader-label">{label}</p>
    </div>
  );
}
