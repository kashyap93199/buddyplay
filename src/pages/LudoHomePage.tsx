import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/Button';
import { createLudoRoom } from '../features/ludo/ludoService';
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
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-6 px-5 py-8">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold text-slate-900">Ludo</h1>
        <Link to="/play" className="text-sm font-semibold text-slate-600 underline">
          Back
        </Link>
      </header>

      <p className="text-slate-700">
        Roll, race, and capture. 2 to 4 players, one board, same dice for everyone.
      </p>

      {error ? (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800 ring-1 ring-rose-200">
          {error}
        </p>
      ) : null}

      <section className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-bold text-slate-900">Play with friends</h2>
        <Button onClick={handleCreate} isLoading={busy} loadingLabel="Creating…">
          Create a room
        </Button>
        <label className="flex flex-col gap-2 text-sm font-semibold text-slate-800">
          Or join with a code
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            maxLength={6}
            autoCapitalize="characters"
            className="rounded-xl border border-slate-300 px-4 py-3 font-mono text-lg tracking-widest"
            placeholder="ABC234"
          />
        </label>
        <Button variant="secondary" onClick={handleJoin} disabled={busy}>
          Join room
        </Button>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-bold text-slate-900">Play alone</h2>
        <p className="text-sm text-slate-700">Play against 1 to 3 bots on this device.</p>
        <Link
          to="/play/ludo/solo"
          className="bp-button-secondary flex items-center justify-center rounded-xl px-4 py-3 text-center font-semibold"
        >
          Solo vs bots
        </Link>
      </section>
    </main>
  );
}
