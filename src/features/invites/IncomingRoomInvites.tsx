import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { joinRoom } from '../rooms';
import { listRoomInvites, respondRoomInvite, type RoomInvite } from './inviteService';

// Shown on the room entry page. Accept goes through the normal joinRoom(code) flow.
export function IncomingRoomInvites() {
  const navigate = useNavigate();
  const [invites, setInvites] = useState<RoomInvite[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const list = await listRoomInvites(null);
      setInvites(list.filter((invite) => invite.direction === 'incoming'));
    } catch {
      // Stay quiet: the entry page still works without invites.
      setInvites([]);
    }
  }, []);

  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => void reload(), 30_000);
    return () => window.clearInterval(timer);
  }, [reload]);

  async function accept(invite: RoomInvite) {
    setBusyId(invite.id);
    setError(null);
    try {
      const code = await respondRoomInvite(invite.id, true);
      if (!code) throw new Error('Room code not found.');
      const response = await joinRoom(code);
      if (response.room) navigate(`/rooms/${response.room.id}`, { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not join the room.');
      await reload();
    } finally {
      setBusyId(null);
    }
  }

  async function decline(invite: RoomInvite) {
    setBusyId(invite.id);
    setError(null);
    try {
      await respondRoomInvite(invite.id, false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Decline failed.');
    } finally {
      await reload();
      setBusyId(null);
    }
  }

  if (invites.length === 0 && !error) return null;

  return (
    <section className="pd-panel mt-6 p-5 sm:p-6" aria-labelledby="incoming-invites-title">
      <h2 id="incoming-invites-title" className="text-lg font-bold text-[#16213a]">
        Friend invites
      </h2>
      {error ? (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}
      <ul className="mt-4 flex flex-col gap-3">
        {invites.map((invite) => (
          <li key={invite.id} className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-semibold text-[#16213a]">{invite.otherName}</p>
              <p className="text-xs text-[#5b6478]">Room {invite.roomCode}</p>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="primary"
                isLoading={busyId === invite.id}
                disabled={busyId !== null}
                onClick={() => void accept(invite)}
              >
                Join
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={busyId !== null}
                onClick={() => void decline(invite)}
              >
                Decline
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
