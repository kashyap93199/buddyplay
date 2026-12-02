import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert } from '../components/Alert';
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
      <main className="flex min-h-dvh items-center justify-center px-6">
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
    <main className="flex min-h-dvh items-center justify-center px-5 py-10 sm:px-8">
      <section
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
        aria-labelledby="setup-title"
      >
        <div className="mb-7 text-center">
          <p className="text-sm font-bold text-indigo-600">BuddyPlay</p>
          <h1
            id="setup-title"
            className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
          >
            What should we call you?
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Pick a display name and let’s play. No account needed.
          </p>
        </div>

        {!isSupabaseConfigured ? (
          <Alert tone="warning">
            Online play is not available right now. Please try again later.
          </Alert>
        ) : null}

        {error ? (
          <div className="mb-5 space-y-3">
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

        <form onSubmit={handleSubmit} noValidate>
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
          </Button>
        </form>
      </section>
    </main>
  );
}
