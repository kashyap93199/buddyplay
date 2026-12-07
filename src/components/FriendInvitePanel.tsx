import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert } from './Alert';
import { Button } from './Button';
import { InitialsAvatar } from './PlayerCard';
import { isOnline, listFriendships, type FriendEntry } from '../features/friends/friendsService';
import { sendRoomInvite } from '../features/invites/inviteService';
import { createRoom } from '../features/rooms';
import { createLudoRoom } from '../features/ludo/ludoService';
import type { GameId } from '../features/rooms/types';

type Props = { gameId: GameId };

// Multiplayer page: pick a friend, a new room is created, the invite is sent, and the lobby opens.
export function FriendInvitePanel({ gameId }: Props) {
  const navigate = useNavigate();
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = () =>
      listFriendships()
        .then((list) => {
          if (active) setFriends(list.filter((entry) => entry.status === 'accepted'));
        })
        .catch((cause: unknown) => {
          if (active) setError(cause instanceof Error ? cause.message : 'Friends could not be loaded.');
        })
        .finally(() => {
          if (active) setLoaded(true);
        });
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  // Only friends online right now can be invited to a new room.
  const now = Date.now();
  const onlineFriends = friends.filter((friend) => isOnline(friend.lastSeenAt, now));

  async function inviteToNewRoom(friend: FriendEntry) {
    setBusyId(friend.otherId);
    setError(null);
    try {
      const response = gameId === 'ludo' ? await createLudoRoom() : await createRoom(gameId);
      const roomId = response.room?.id;
      if (!roomId) throw new Error('The room could not be created. Please try again.');
      // The room exists even if the invite fails; the lobby has its own invite list to retry.
      await sendRoomInvite(roomId, friend.otherId);
      navigate(gameId === 'ludo' ? `/ludo/rooms/${roomId}` : `/rooms/${roomId}`, { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Invite not sent. Please try again.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="pd-panel mt-6 p-6 sm:p-8" aria-labelledby="friend-invite-title">
      <h2 id="friend-invite-title" className="text-lg font-bold text-[#16213a]">
        Invite a buddy
      </h2>
      <p className="mt-2 text-sm text-[#5b6478]">Choose a friend. A new room will be created and the invite will be sent to them.</p>

      {error ? (
        <div className="mt-4">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}

      {!loaded ? (
        <p className="mt-4 text-sm text-[#5b6478]">Loading friends…</p>
      ) : friends.length === 0 ? (
        <p className="mt-4 text-sm text-[#5b6478]">
          You have no friends yet.{' '}
          <Link to="/friends" className="bp-link">
            Add friends
          </Link>
        </p>
      ) : onlineFriends.length === 0 ? (
        <p className="mt-4 text-sm text-[#5b6478]">
          No friends are online right now. They will appear here when they come online.
        </p>
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {onlineFriends.map((friend) => (
            <li key={friend.otherId} className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <InitialsAvatar name={friend.displayName} />
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[#16213a]">{friend.displayName}</p>
                  <p className="text-xs text-[#5b6478]">@{friend.username}</p>
                </div>
              </div>
              <Button
                type="button"
                variant="secondary"
                isLoading={busyId === friend.otherId}
                disabled={busyId !== null}
                onClick={() => void inviteToNewRoom(friend)}
              >
                Invite
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
