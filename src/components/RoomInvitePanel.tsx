import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from './Alert';
import { Button } from './Button';
import { InitialsAvatar, SectionHeading } from './PlayerCard';
import { isOnline, listFriendships, type FriendEntry } from '../features/friends/friendsService';
import { listRoomInvites, sendRoomInvite, type RoomInvite } from '../features/invites/inviteService';

type Props = {
  roomId: string;
  memberIds: string[];
  roomOpen: boolean;
  isFull: boolean;
};

// Lobby section: invite accepted friends who are not in the room yet.
export function RoomInvitePanel({ roomId, memberIds, roomOpen, isFull }: Props) {
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [outgoing, setOutgoing] = useState<RoomInvite[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [list, invites] = await Promise.all([listFriendships(), listRoomInvites(roomId)]);
      setFriends(list.filter((entry) => entry.status === 'accepted'));
      setOutgoing(invites.filter((invite) => invite.direction === 'outgoing'));
    } catch (cause) {
      setMessage({ tone: 'error', text: cause instanceof Error ? cause.message : 'Friends could not be loaded.' });
    } finally {
      setLoaded(true);
    }
  }, [roomId]);

  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => void reload(), 30_000);
    return () => window.clearInterval(timer);
  }, [reload]);

  async function handleInvite(friend: FriendEntry) {
    setBusyId(friend.otherId);
    setMessage(null);
    try {
      await sendRoomInvite(roomId, friend.otherId);
      setMessage({ tone: 'success', text: `Invite sent to ${friend.displayName}.` });
      await reload();
    } catch (cause) {
      setMessage({ tone: 'error', text: cause instanceof Error ? cause.message : 'Invite not sent.' });
    } finally {
      setBusyId(null);
    }
  }

  const now = Date.now();
  // Only friends online right now, and not already in the room.
  const candidates = friends.filter(
    (friend) => !memberIds.includes(friend.otherId) && isOnline(friend.lastSeenAt, now),
  );
  const canInvite = roomOpen && !isFull;

  return (
    <section className="pd-panel mt-5 rounded-3xl p-5 sm:p-6" aria-labelledby="invite-heading">
      <SectionHeading title="Invite a buddy" />
      <h2 id="invite-heading" className="sr-only">
        Invite a buddy
      </h2>

      {message ? (
        <div className="mt-4">
          <Alert tone={message.tone}>{message.text}</Alert>
        </div>
      ) : null}

      {!loaded ? (
        <p className="mt-4 text-sm text-[#5b6478]">Loading friends…</p>
      ) : candidates.length === 0 ? (
        <p className="mt-4 text-sm text-[#5b6478]">
          No online friends to invite right now.{' '}
          <Link to="/friends" className="bp-link">
            View friends
          </Link>
        </p>
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {candidates.map((friend) => {
            const alreadySent = outgoing.some((invite) => invite.otherId === friend.otherId);
            return (
              <li key={friend.otherId} className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <InitialsAvatar name={friend.displayName} />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#16213a]">{friend.displayName}</p>
                    <p className="text-xs text-[#5b6478]">
                      {isOnline(friend.lastSeenAt, now) ? 'Online' : 'Offline'}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!canInvite || alreadySent || busyId !== null}
                  isLoading={busyId === friend.otherId}
                  onClick={() => void handleInvite(friend)}
                >
                  {alreadySent ? 'Invited' : 'Invite'}
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {!canInvite ? (
        <p className="mt-4 text-xs text-[#5b6478]">
          {isFull ? 'The room is full.' : 'You cannot send invites after the game has started.'}
        </p>
      ) : null}
    </section>
  );
}
