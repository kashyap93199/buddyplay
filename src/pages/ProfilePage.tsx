import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { usePlayer } from '../features/player/usePlayer';
import { DISPLAY_NAME_MAX_LENGTH } from '../features/player/validation';

export function ProfilePage() {
  const { player, updateDisplayName, changeAvatar, setReadReceipts, logOut, error, clearError } = usePlayer();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState(player?.displayName ?? '');
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState<'name' | 'photo' | 'receipts' | 'logout' | null>(null);

  if (!player) return null;

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setBusy('name');
    try {
      await updateDisplayName(displayName);
      setMessage({ tone: 'success', text: 'Display name saved.' });
    } catch (cause) {
      setMessage({ tone: 'error', text: cause instanceof Error ? cause.message : 'Something went wrong.' });
    } finally {
      setBusy(null);
    }
  }

  async function onPhotoChosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setMessage(null);
    setBusy('photo');
    try {
      await changeAvatar(file);
      setMessage({ tone: 'success', text: 'Photo saved.' });
    } catch (cause) {
      setMessage({ tone: 'error', text: cause instanceof Error ? cause.message : 'Something went wrong.' });
    } finally {
      setBusy(null);
    }
  }

  async function toggleReceipts(enabled: boolean) {
    setMessage(null);
    setBusy('receipts');
    try {
      await setReadReceipts(enabled);
    } catch (cause) {
      setMessage({ tone: 'error', text: cause instanceof Error ? cause.message : 'Something went wrong.' });
    } finally {
      setBusy(null);
    }
  }

  async function handleLogout() {
    setBusy('logout');
    try {
      await logOut();
      navigate('/login', { replace: true });
    } catch (cause) {
      setMessage({ tone: 'error', text: cause instanceof Error ? cause.message : 'Something went wrong.' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="pd-home bp-page min-h-dvh px-5 py-10 sm:px-8">
      <section className="mx-auto w-full max-w-md space-y-8" aria-labelledby="profile-title">
        <header className="flex items-center justify-between">
          <h1 id="profile-title" className="pd-setup-title text-2xl">
            Profile
          </h1>
          <Link to="/play" className="font-semibold underline">
            Games
          </Link>
        </header>

        {error ? <Alert tone="error">{error}</Alert> : null}
        {message ? <Alert tone={message.tone === 'success' ? 'success' : 'error'}>{message.text}</Alert> : null}

        <div className="flex items-center gap-5">
          {player.avatarUrl ? (
            <img
              src={player.avatarUrl}
              alt={`${player.displayName}'s photo`}
              width={96}
              height={96}
              className="size-24 rounded-full object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex size-24 items-center justify-center rounded-full bg-[var(--color-bp-border)] text-3xl font-bold"
            >
              {player.displayName.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold">{player.displayName}</p>
            <p className="truncate text-sm">@{player.username}</p>
            <label className="mt-3 inline-block cursor-pointer font-semibold underline">
              {busy === 'photo' ? 'Uploading…' : 'Change photo'}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={busy !== null}
                onChange={onPhotoChosen}
              />
            </label>
            <p className="mt-1 text-xs">256×256, up to 150 KB. It is resized in your browser.</p>
          </div>
        </div>

        <form noValidate onSubmit={saveName} className="space-y-4">
          <Input
            label="Display name"
            name="displayName"
            value={displayName}
            onChange={(event) => {
              setDisplayName(event.target.value);
              if (error) clearError();
            }}
            helperText={`${DISPLAY_NAME_MAX_LENGTH} characters max.`}
            disabled={busy !== null}
            required
          />
          <Button type="submit" isLoading={busy === 'name'} loadingLabel="Saving…" className="w-full">
            Save display name
          </Button>
        </form>

        <div className="space-y-3 rounded-md border border-[var(--color-bp-border)] p-5">
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 size-4"
              checked={player.readReceipts}
              disabled={busy !== null}
              onChange={(event) => void toggleReceipts(event.target.checked)}
            />
            <span>
              <span className="block font-semibold">Seen ticks dikhayein</span>
              <span className="block text-sm">
                If you turn this off, you will not see others' read receipts, and they will not see yours.
              </span>
            </span>
          </label>
        </div>

        <Button variant="secondary" onClick={handleLogout} isLoading={busy === 'logout'} className="w-full">
          Logout
        </Button>
      </section>
    </main>
  );
}
