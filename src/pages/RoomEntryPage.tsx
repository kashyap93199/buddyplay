import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { BuddyPlayLogo } from '../components/BuddyPlayLogo';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { LoadingState } from '../components/LoadingState';
import { usePlayer } from '../features/player/usePlayer';
import { createRoom, joinRoom, RoomOperationError } from '../features/rooms';
import type { GameId } from '../features/rooms/types';
import { gameTitle } from '../features/matches/gameMeta';
import {
  isValidRoomCode,
  sanitizeRoomCodeInput,
} from '../features/rooms/validation';

const playableGames: readonly GameId[] = [
  'tic-tac-toe',
  'connect-four',
  'memory-match',
  'dots-and-boxes',
  'stone-paper-scissors',
];

export function RoomEntryPage() {
  const { player, isLoading } = usePlayer();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // ?game=connect-four picks the game for a room this player creates.
  const requestedGame = searchParams.get('game') ?? '';
  const roomGame: GameId = playableGames.includes(requestedGame as GameId)
    ? (requestedGame as GameId)
    : 'tic-tac-toe';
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
      <main className="bp-page flex min-h-dvh items-center justify-center px-6">
        <LoadingState label="Getting your player ready…" />
      </main>
    );
  }

  if (!player) {
    return (
      <main className="bp-page flex min-h-dvh items-center justify-center px-5 py-10">
        <section className="bp-panel w-full max-w-md rounded-3xl p-6 text-center sm:p-8">
          <div className="flex justify-center">
            <BuddyPlayLogo />
          </div>
          <h1 className="mt-6 text-2xl font-extrabold tracking-[-0.035em] text-[var(--color-bp-text)]">
            Choose your display name first
          </h1>
          <p className="mt-3 text-sm leading-6 text-[var(--color-bp-muted)]">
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
      const response = await createRoom(roomGame);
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
    <main className="bp-page flex min-h-dvh items-center justify-center px-5 py-10 sm:px-8">
      <div className="bp-enter w-full max-w-md">
        <div className="mb-7 flex justify-center">
          <BuddyPlayLogo />
        </div>

        <section
          className="bp-panel rounded-3xl p-6 sm:p-8"
          aria-labelledby="room-entry-title"
        >
          <div className="text-center">
            <span className="bp-badge bp-badge-cyan">Multiplayer</span>
            <h1
              id="room-entry-title"
              className="mt-4 text-3xl font-extrabold tracking-[-0.04em] text-[var(--color-bp-text)]"
            >
              Play with a buddy
            </h1>
            <p className="mt-3 text-sm leading-6 text-[var(--color-bp-muted)]">
              Hi {player.displayName}! Create a private room or enter your
              buddy’s code.
            </p>
          </div>

          {error ? (
            <div className="mt-6">
              <Alert tone="error">{error}</Alert>
            </div>
          ) : null}

          <div className="mt-7 rounded-2xl border border-[rgb(121_87_255/0.22)] bg-[rgb(121_87_255/0.07)] p-5">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[rgb(121_87_255/0.24)] bg-[rgb(121_87_255/0.12)] text-[#c7b8ff]"
              >
                <svg
                  className="size-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path
                    d="M12 5v14M5 12h14"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <div>
                <h2 className="text-sm font-bold text-[var(--color-bp-text)]">
                  Start a private room
                </h2>
                <p className="mt-1 text-xs leading-5 text-[var(--color-bp-muted)]">
                  You’ll get a six-character code to share with one buddy.
                </p>
              </div>
            </div>
            <Button
              type="button"
              isLoading={activeAction === 'create'}
              loadingLabel="Creating room…"
              disabled={activeAction !== null}
              onClick={handleCreate}
              className="mt-4 w-full"
            >
              {roomGame === 'tic-tac-toe' ? 'Create a room' : `Create a ${gameTitle(roomGame)} room`}
              <span aria-hidden="true">→</span>
            </Button>
          </div>

          <div className="my-6 flex items-center gap-3" aria-hidden="true">
            <span className="bp-divider flex-1" />
            <span className="text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-[var(--color-bp-subtle)]">
              or join with code
            </span>
            <span className="bp-divider flex-1" />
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
              className="text-center text-xl font-extrabold uppercase tracking-[0.24em]"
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

        <p className="mt-5 text-center text-xs text-[var(--color-bp-subtle)]">
          Two players. One room. No spectators.
        </p>
      </div>
    </main>
  );
}