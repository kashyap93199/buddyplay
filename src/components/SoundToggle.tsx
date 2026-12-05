import { useSyncExternalStore } from 'react';
import { isSfxMuted, setSfxMuted, subscribeSfxMuted } from '../lib/sfx';

// Sound on/off button. Shared state: the choice applies to every game and is remembered.
export function SoundToggle() {
  const muted = useSyncExternalStore(subscribeSfxMuted, isSfxMuted, () => false);
  return (
    <button
      type="button"
      onClick={() => setSfxMuted(!muted)}
      aria-pressed={!muted}
      aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
      title={muted ? 'Sound off' : 'Sound on'}
      className="bp-button-secondary inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold"
    >
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M11 5 6 9H2v6h4l5 4V5z" fill="currentColor" stroke="none" />
        {muted ? (
          <path d="m23 9-6 6M17 9l6 6" />
        ) : (
          <>
            <path d="M15.5 8.5a5 5 0 0 1 0 7" />
            <path d="M19 5a10 10 0 0 1 0 14" />
          </>
        )}
      </svg>
      <span>{muted ? 'Sound off' : 'Sound on'}</span>
    </button>
  );
}
