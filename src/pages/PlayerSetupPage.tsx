import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { BuddyPlayMark } from '../components/BuddyPlayLogo';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { LoadingState } from '../components/LoadingState';
import { usePlayer } from '../features/player/usePlayer';
import {
  DISPLAY_NAME_MAX_LENGTH,
  validateDisplayName,
} from '../features/player/validation';
import { isSupabaseConfigured } from '../services/supabase/client';

type SetupLocationState = {
  from?: string;
};

export function PlayerSetupPage() {
  const {
    player,
    isLoading,
    error,
    saveDisplayName,
    retryRestoringPlayer,
    clearError,
  } = usePlayer();
  const [displayName, setDisplayName] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [isSaving, setIsSaving] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  if (isLoading) {
    return (
      <main className="bp-page flex min-h-dvh items-center justify-center px-6">
        <LoadingState label="Getting your player ready…" />
      </main>
    );
  }

  if (player) {
    const state = location.state as SetupLocationState | null;
    return <Navigate to={state?.from ?? '/play'} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearError();

    const validation = validateDisplayName(displayName);
    if (!validation.valid) {
      setFieldError(validation.error);
      return;
    }

    setFieldError(undefined);
    setIsSaving(true);
    try {
      await saveDisplayName(validation.value);
      const state = location.state as SetupLocationState | null;
      navigate(state?.from ?? '/play', { replace: true });
    } catch {
      // PlayerProvider exposes the friendly error message in the alert.
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <main className="bp-page flex min-h-dvh items-center justify-center px-5 py-10 sm:px-8">
      <section
        className="bp-panel bp-enter w-full max-w-md rounded-3xl p-6 sm:p-8"
        aria-labelledby="setup-title"
      >
        <div className="text-center">
          <div className="flex justify-center">
            <span className="relative">
              <BuddyPlayMark className="size-16" />
              <span
                aria-hidden="true"
                className="absolute -inset-3 -z-10 rounded-full bg-[var(--color-bp-primary)] opacity-15 blur-2xl"
              />
            </span>
          </div>
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.2em] text-[#b8a5ff]">
            Welcome to BuddyPlay
          </p>
          <h1
            id="setup-title"
            className="mt-3 text-3xl font-extrabold tracking-[-0.04em] text-[var(--color-bp-text)] sm:text-4xl"
          >
            What should we call you?
          </h1>
          <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-[var(--color-bp-muted)]">
            Pick a display name and let’s play. No account, email, or password
            needed.
          </p>
        </div>

        {!isSupabaseConfigured ? (
          <div className="mt-6">
            <Alert tone="warning">
              Online play is not available right now. Please try again later.
            </Alert>
          </div>
        ) : null}

        {error ? (
          <div className="mt-6 space-y-3">
            <Alert tone="error">{error}</Alert>
            <Button
              type="button"
              variant="secondary"
              onClick={retryRestoringPlayer}
              className="w-full"
            >
              Try restoring again
            </Button>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="mt-7">
          <Input
            label="Display name"
            name="displayName"
            type="text"
            value={displayName}
            onChange={(event) => {
              setDisplayName(event.target.value);
              if (fieldError) setFieldError(undefined);
              if (error) clearError();
            }}
            placeholder="Your buddy name"
            helperText={`Up to ${DISPLAY_NAME_MAX_LENGTH} characters.`}
            error={fieldError}
            autoComplete="nickname"
            autoCapitalize="words"
            autoFocus
            disabled={isSaving || !isSupabaseConfigured}
            required
          />
          <Button
            type="submit"
            isLoading={isSaving}
            loadingLabel="Getting ready…"
            disabled={!isSupabaseConfigured}
            className="mt-6 w-full"
          >
            Continue
            <span aria-hidden="true">→</span>
          </Button>
        </form>

        <div className="mt-7 flex items-center gap-3" aria-hidden="true">
          <span className="bp-divider flex-1" />
          <span className="text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-[var(--color-bp-subtle)]">
            No signup
          </span>
          <span className="bp-divider flex-1" />
        </div>
        <p className="mt-4 text-center text-xs leading-5 text-[var(--color-bp-subtle)]">
          Your temporary player stays ready when you refresh this browser.
        </p>
      </section>
    </main>
  );
}