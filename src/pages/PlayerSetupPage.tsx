import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { BuddyPlayLogo } from '../components/BuddyPlayLogo';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { GameLoading } from '../components/GameLoading';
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
      <main className="pd-home bp-page flex min-h-dvh items-center justify-center px-6">
        <GameLoading label="Getting your player ready…" />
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
    <main className="pd-home pd-setup bp-page flex min-h-dvh items-center justify-center px-5 py-10 sm:px-8">
      <section className="pd-setup-card bp-enter w-full max-w-md" aria-labelledby="setup-title">
        <div className="text-center">
          <div className="flex justify-center">
            <BuddyPlayLogo className="items-center" />
          </div>
          <span className="pd-eyebrow mt-7">
            <span aria-hidden="true" className="pd-eyebrow-dot" />
            Welcome to BuddyPlay
          </span>
          <h1 id="setup-title" className="pd-setup-title mt-4">
            What should we call you?
          </h1>
          <p className="pd-setup-lede mx-auto mt-3 max-w-sm">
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
            className="pd-setup-submit mt-6 w-full"
          >
            Continue
            <span aria-hidden="true">→</span>
          </Button>
        </form>

        <div className="mt-7 flex items-center gap-3" aria-hidden="true">
          <span className="pd-setup-rule flex-1" />
          <span className="pd-setup-tag">No signup</span>
          <span className="pd-setup-rule flex-1" />
        </div>
        <p className="pd-setup-note mt-4 text-center">
          Your temporary player stays ready when you refresh this browser.
        </p>
      </section>
    </main>
  );
}
