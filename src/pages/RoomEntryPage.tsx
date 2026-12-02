import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { LoadingState } from '../components/LoadingState';
import { usePlayer } from '../features/player/usePlayer';
import { createRoom, joinRoom, RoomOperationError } from '../features/rooms';
import { isValidRoomCode, sanitizeRoomCodeInput } from '../features/rooms/validation';

export function RoomEntryPage() {
  const { player, isLoading } = usePlayer();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [code, setCode] = useState(() => {
    const invitedCode = searchParams.get('code') ?? '';
    return sanitizeRoomCodeInput(invitedCode);
  });
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [activeAction, setActiveAction] = useState<'create' | 'join' | null>(
    null,
  );

  if (isLoading) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6">
        <LoadingState label="Getting your player ready…" />
      </main>
    );
  }

  if (!player) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-5 py-10">
        <section className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
          <p className="text-sm font-bold text-indigo-600">BuddyPlay</p>
          <h1 className="mt-3 text-2xl font-bold text-slate-900">
            Choose your display name first
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            We’ll use your temporary player for this room.
          </p>
          <Button className="mt-6 w-full" onClick={() => navigate('/setup')}>
            Set up my player
          </Button>
        </section>
      </main>
    );
  }

  async function handleCreate() {
    setError(null);
    setFieldError(undefined);
    setActiveAction('create');

    try {
      const response = await createRoom();
      if (response.room) {
        navigate(`/rooms/${response.room.id}`, { replace: true });
      }
    } catch (cause) {
      setError(
        cause instanceof RoomOperationError
          ? cause.message
          : 'We could not create the room. Please try again.',
      );
    } finally {
      setActiveAction(null);
    }
  }

  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const normalizedCode = code.trim().toUpperCase();
    if (!isValidRoomCode(normalizedCode)) {
      setFieldError('Enter the 6-character code from your buddy.');
      return;
    }

    setFieldError(undefined);
    setActiveAction('join');

    try {
      const response = await joinRoom(normalizedCode);
      if (response.room) {
        navigate(`/rooms/${response.room.id}`, { replace: true });
      }
    } catch (cause) {
      setError(
        cause instanceof RoomOperationError
          ? cause.message
          : 'We could not join the room. Please try again.',
      );
    } finally {
      setActiveAction(null);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-10 sm:px-8">
      <section
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
        aria-labelledby="room-entry-title"
      >
        <div className="text-center">
          <p className="text-sm font-bold text-indigo-600">BuddyPlay</p>
          <h1
            id="room-entry-title"
            className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
          >
            Play with a buddy
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Hi {player.displayName}! Create a room or enter your buddy’s code.
          </p>
        </div>

        {error ? (
          <div className="mt-6">
            <Alert tone="error">{error}</Alert>
          </div>
        ) : null}

        <div className="mt-7">
          <Button
            type="button"
            isLoading={activeAction === 'create'}
            loadingLabel="Creating room…"
            disabled={activeAction !== null}
            onClick={handleCreate}
            className="w-full"
          >
            Create a room
          </Button>
          <p className="mt-2 text-center text-sm text-slate-500">
            You’ll get a 6-character code to share.
          </p>
        </div>

        <div className="my-7 flex items-center gap-3" aria-hidden="true">
          <span className="h-px flex-1 bg-slate-200" />
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            or
          </span>
          <span className="h-px flex-1 bg-slate-200" />
        </div>

        <form onSubmit={handleJoin} noValidate>
          <Input
            label="Room code"
            name="roomCode"
            type="text"
            value={code}
            onChange={(event) => {
              setCode(sanitizeRoomCodeInput(event.target.value));
              if (fieldError) setFieldError(undefined);
              if (error) setError(null);
            }}
            placeholder="ABC234"
            helperText="Six letters or numbers. No 0, O, 1, or I."
            error={fieldError}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            inputMode="text"
            maxLength={6}
            disabled={activeAction !== null}
            required
            className="text-center text-xl font-bold uppercase tracking-[0.2em]"
          />
          <Button
            type="submit"
            variant="secondary"
            isLoading={activeAction === 'join'}
            loadingLabel="Joining room…"
            disabled={activeAction !== null}
            className="mt-5 w-full"
          >
            Join room
          </Button>
        </form>
      </section>
    </main>
  );
}
