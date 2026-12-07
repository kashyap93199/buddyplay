import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { MessageBell } from '../components/MessageBell';
import { Input } from '../components/Input';
import { usePlayer } from '../features/player/usePlayer';
import {
  findPlayerByUsername,
  isOnline,
  listFriendships,
  removeFriend,
  respondToFriendRequest,
  sendFriendRequest,
  type FriendEntry,
  type FriendSearchResult,
} from '../features/friends/friendsService';

export function FriendsPage() {
  const { player } = usePlayer();
  const [entries, setEntries] = useState<FriendEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<FriendSearchResult | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const reload = useCallback(async () => {
    try {
      setEntries(await listFriendships());
    } catch (cause) {
      setMessage({ tone: 'error', text: cause instanceof Error ? cause.message : 'Friends could not be loaded.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    // Refresh the list and online dots every 30 seconds.
    const timer = window.setInterval(() => {
      setNow(Date.now());
      void reload();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [reload]);

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setBusy(true);
    try {
      setFound(await findPlayerByUsername(search));
    } catch (cause) {
      setFound(undefined);
      setMessage({ tone: 'error', text: cause instanceof Error ? cause.message : 'Search failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function act(task: () => Promise<void>, success: string) {
    setMessage(null);
    setBusy(true);
    try {
      await task();
      setMessage({ tone: 'success', text: success });
      await reload();
    } catch (cause) {
      setMessage({ tone: 'error', text: cause instanceof Error ? cause.message : 'Something went wrong.' });
    } finally {
      setBusy(false);
    }
  }

  const friends = entries.filter((entry) => entry.status === 'accepted');
  const incoming = entries.filter((entry) => entry.status === 'pending' && entry.direction === 'incoming');
  const outgoing = entries.filter((entry) => entry.status === 'pending' && entry.direction === 'outgoing');
  const alreadyKnown = found ? entries.some((entry) => entry.otherId === found.id) : false;

  return (
    <main className="pd-home bp-page min-h-dvh px-5 py-10 sm:px-8">
      <section className="mx-auto w-full max-w-md space-y-8" aria-labelledby="friends-title">
        <header className="flex items-center justify-between">
          <h1 id="friends-title" className="pd-setup-title text-2xl">
            Friends
          </h1>
          <div className="flex items-center gap-4 text-sm font-semibold">
            <MessageBell />
            <Link to="/play" className="underline">
              Games
            </Link>
            <Link to="/profile" className="underline">
              Profile
            </Link>
          </div>
        </header>

        {message ? <Alert tone={message.tone === 'success' ? 'success' : 'error'}>{message.text}</Alert> : null}

        <form noValidate onSubmit={handleSearch} className="space-y-4">
          <Input
            label="Find a friend by username"
            name="friendSearch"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setFound(undefined);
            }}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            disabled={busy}
          />
          <Button type="submit" isLoading={busy} loadingLabel="Searching…" variant="secondary" className="w-full">
            Search
          </Button>
        </form>

        {found === null ? <p className="text-sm">No user found with this username.</p> : null}
        {found ? (
          <div className="flex items-center justify-between gap-3 rounded-md border border-[var(--color-bp-border)] p-4">
            <div className="min-w-0">
              <p className="truncate font-semibold">{found.displayName}</p>
              <p className="truncate text-sm">@{found.username}</p>
            </div>
            {found.id === player?.id ? (
              <span className="text-sm">This is you</span>
            ) : alreadyKnown ? (
              <span className="text-sm">Already connected</span>
            ) : (
              <Button
                onClick={() => act(() => sendFriendRequest(found.username), `Request sent to ${found.username}.`)}
                disabled={busy}
              >
                Send request
              </Button>
            )}
          </div>
        ) : null}

        {incoming.length > 0 ? (
          <section aria-labelledby="incoming-title" className="space-y-3">
            <h2 id="incoming-title" className="font-semibold">
              Friend requests ({incoming.length})
            </h2>
            {incoming.map((entry) => (
              <div key={entry.friendshipId} className="flex items-center justify-between gap-3">
                <span className="truncate">
                  {entry.displayName} <span className="text-sm">@{entry.username}</span>
                </span>
                <span className="flex shrink-0 gap-2">
                  <Button
                    onClick={() => act(() => respondToFriendRequest(entry.friendshipId, true), 'Friend added.')}
                    disabled={busy}
                  >
                    Accept
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => act(() => respondToFriendRequest(entry.friendshipId, false), 'Request declined.')}
                    disabled={busy}
                  >
                    Decline
                  </Button>
                </span>
              </div>
            ))}
          </section>
        ) : null}

        <section aria-labelledby="friends-list-title" className="space-y-3">
          <h2 id="friends-list-title" className="font-semibold">
            Aapke friends
          </h2>
          {loading ? <p className="text-sm">Loading…</p> : null}
          {!loading && friends.length === 0 ? <p className="text-sm">No friends yet. Search by username above.</p> : null}
          {friends.map((entry) => {
            const online = isOnline(entry.lastSeenAt, now);
            return (
              <div key={entry.friendshipId} className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-label={online ? 'Online' : 'Offline'}
                    className={`size-2.5 shrink-0 rounded-full ${online ? 'bg-green-500' : 'bg-gray-400'}`}
                  />
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{entry.displayName}</p>
                    <p className="truncate text-sm">@{entry.username} · {online ? 'Online' : 'Offline'}</p>
                  </div>
                </div>
                <span className="flex shrink-0 gap-2">
                  {entry.status === 'accepted' ? (
                    <Link className="bp-button bp-button-secondary" to={`/friends/${entry.otherId}/chat`}>
                      Message
                    </Link>
                  ) : null}
                  <Button
                    variant="secondary"
                    onClick={() => act(() => removeFriend(entry.otherId), 'Friend removed.')}
                    disabled={busy}
                  >
                    Remove
                  </Button>
                </span>
              </div>
            );
          })}
        </section>

        {outgoing.length > 0 ? (
          <section aria-labelledby="outgoing-title" className="space-y-2">
            <h2 id="outgoing-title" className="font-semibold">
              Sent requests
            </h2>
            {outgoing.map((entry) => (
              <p key={entry.friendshipId} className="text-sm">
                Waiting for @{entry.username} to respond
              </p>
            ))}
          </section>
        ) : null}
      </section>
    </main>
  );
}
