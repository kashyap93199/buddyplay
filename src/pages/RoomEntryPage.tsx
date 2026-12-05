import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { BuddyPlayLogo } from '../components/BuddyPlayLogo';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { GameLoading } from '../components/GameLoading';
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

const CODE_INPUT_ID = 'room-code-input';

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
      <main className="pd-game pd-game--multiplayer bp-page flex min-h-dvh items-center justify-center px-6">
        <GameLoading label="Getting your player ready…" />
      </main>
    );
  }

  if (!player) {
    return (
      <main className="pd-game pd-game--multiplayer bp-page flex min-h-dvh items-center justify-center px-5 py-10">
        <section className="pd-panel w-full max-w-md p-6 text-center sm:p-8">
          <div className="flex justify-center">
            <BuddyPlayLogo />
          </div>
          <h1 className="pd-setup-title mt-6">Choose your display name first</h1>
          <p className="pd-setup-lede mx-auto mt-3">
            We’ll use your temporary player for this room.
          </p>
          <Button className="mt-6 w-full" onClick={() => navigate('/setup')}>
            Set up my player
          </Button>
        </section>
      </main>
    );
  }

  function focusCodeInput() {
    document.getElementById(CODE_INPUT_ID)?.focus();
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
    if (activeAction !== null) return;
    setError(null);

    const normalizedCode = code.trim().toUpperCase();
    if (!isValidRoomCode(normalizedCode)) {
      // Wrong or short code: say what is wrong and put the cursor back in the box.
      setFieldError('Enter the 6-character code from your buddy.');
      focusCodeInput();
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
    <main className="pd-game pd-game--multiplayer bp-page px-5 py-6 sm:px-8 sm:py-8">
      <div className="bp-enter mx-auto w-full max-w-md">
        <Link to="/play" className="pd-back">
          <span aria-hidden="true">←</span> All games
        </Link>

        <div className="mt-6 flex justify-center">
          <BuddyPlayLogo />
        </div>

        <section
          className="pd-panel mt-6 p-6 sm:p-8"
          aria-labelledby="room-entry-title"
        >
          <div className="text-center">
            <span className="pd-chip pd-chip-accent">Multiplayer</span>
            <h1 id="room-entry-title" className="pd-setup-title mt-4">
              Play with a buddy
            </h1>
            <p className="pd-setup-lede mx-auto mt-3">
              Hi {player.displayName}! Create a private room or enter your
              buddy’s code.
            </p>
          </div>

          {error ? (
            <div className="mt-6">
              <Alert tone="error">{error}</Alert>
            </div>
          ) : null}

          <div className="pd-room-create mt-7">
            <h2>Start a private room</h2>
            <p>You’ll get a six-character code to share with one buddy.</p>
            <Button
              type="button"
              isLoading={activeAction === 'create'}
              loadingLabel="Creating room…"
              disabled={activeAction !== null}
              onClick={handleCreate}
              className="pd-setup-submit mt-4 w-full"
            >
              {roomGame === 'tic-tac-toe' ? 'Create a room' : `Create a ${gameTitle(roomGame)} room`}
              <span aria-hidden="true">→</span>
            </Button>
          </div>

          <div className="mt-7 flex items-center gap-3" aria-hidden="true">
            <span className="pd-setup-rule flex-1" />
            <span className="pd-setup-tag">Or join with code</span>
            <span className="pd-setup-rule flex-1" />
          </div>

          <form onSubmit={handleJoin} noValidate className="mt-6">
            <Input
              id={CODE_INPUT_ID}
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
              enterKeyHint="go"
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

        <p className="pd-setup-note mt-5 text-center">
          Two players. One room. No spectators.
        </p>
      </div>
    </main>
  );
}
