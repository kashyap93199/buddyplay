import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/Button';
import { createLudoRoom } from '../features/ludo/ludoService';
import { FriendInvitePanel } from '../components/FriendInvitePanel';
import { joinRoom } from '../features/rooms/roomService';

const CODE_PATTERN = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

export function LudoHomePage() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleCreate() {
    setBusy(true);
    setError('');
    try {
      const response = await createLudoRoom();
      if (!response.room) throw new Error('We could not create the room. Please try again.');
      navigate(`/ludo/rooms/${response.room.id}`);
    } catch (cause) {
      setError(errorText(cause));
      setBusy(false);
    }
  }

  async function handleJoin() {
    const normalized = code.trim().toUpperCase();
    if (!CODE_PATTERN.test(normalized)) {
      setError('Enter a valid 6-character room code.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await joinRoom(normalized);
      if (!response.room) throw new Error('That room is not available.');
      navigate(`/ludo/rooms/${response.room.id}`);
    } catch (cause) {
      setError(errorText(cause));
      setBusy(false);
    }
  }

  return (
    <main className="pd-game pd-game--ludo bp-page px-5 py-6 sm:px-8 sm:py-8">
      <div className="pd-detail bp-enter mx-auto w-full max-w-xl">
        <Link to="/play" className="pd-back">
          <span aria-hidden="true">←</span> All games
        </Link>

        <header className="pd-detail-head">
          <div className="pd-detail-art">
            <img src="/art/card-ludo.webp" alt="" width={900} height={491} decoding="async" />
          </div>
          <span className="pd-chip pd-chip-accent">2 to 4 players</span>
          <h1>Ludo</h1>
          <p>Roll, race, and capture. 2 to 4 players, one board, same dice for everyone.</p>
        </header>

        {error ? (
          <p role="alert" className="pd-ludo-alert mt-6">
            {error}
          </p>
        ) : null}

        <section className="pd-ludo-card mt-6" aria-labelledby="ludo-friends">
          <h2 id="ludo-friends">Play with friends</h2>
          <Button onClick={handleCreate} isLoading={busy} loadingLabel="Creating…" className="w-full">
            Create a room
          </Button>
          <label className="pd-ludo-label">
            Or join with a code
            <input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              maxLength={6}
              autoCapitalize="characters"
              className="pd-ludo-input"
              placeholder="ABC234"
            />
          </label>
          <Button variant="secondary" onClick={handleJoin} disabled={busy} className="w-full">
            Join room
          </Button>
        </section>

        <div className="mt-5">
          <FriendInvitePanel gameId="ludo" />
        </div>

        <section className="pd-ludo-card mt-5" aria-labelledby="ludo-alone">
          <h2 id="ludo-alone">Play alone</h2>
          <p className="pd-ludo-copy">Play against 1 to 3 bots on this device.</p>
          <Link
            to="/play/ludo/solo"
            className="bp-button-secondary pd-ludo-solo flex items-center justify-center text-center"
          >
            Solo vs bots
          </Link>
        </section>
      </div>
    </main>
  );
}
