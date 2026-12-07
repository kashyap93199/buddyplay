import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getSupabaseClient } from '../services/supabase/client';
import { listUnreadDirectSummary, type UnreadDirectSummary } from '../features/chat/dmService';
import { usePlayer } from '../features/player/usePlayer';
import { listRoomInvites, respondRoomInvite, type RoomInvite } from '../features/invites/inviteService';
import { joinRoom } from '../features/rooms';
import { gameTitle } from '../features/matches/gameMeta';
import type { GameId } from '../features/rooms/types';

const REFRESH_MS = 15_000;
const FLASH_MS = 4_000;

function roomPath(gameId: string, roomId: string): string {
  return gameId === 'ludo' ? `/ludo/rooms/${roomId}` : `/rooms/${roomId}`;
}

function knownGameTitle(gameId: string): string {
  try {
    return gameTitle(gameId as GameId);
  } catch {
    return gameId;
  }
}

// Header bell: unread friend messages and incoming game invites from friends.
// Highlights when something new arrives; a DM click opens the chat, invites can be joined or declined here.
export function MessageBell() {
  const { player } = usePlayer();
  const navigate = useNavigate();
  const [items, setItems] = useState<UnreadDirectSummary[]>([]);
  const [invites, setInvites] = useState<RoomInvite[]>([]);
  const [open, setOpen] = useState(false);
  const [flash, setFlash] = useState(false);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const previousTotal = useRef(0);
  const unreadTotal = items.reduce((sum, item) => sum + item.unreadCount, 0);
  const total = unreadTotal + invites.length;

  const refresh = useCallback(async () => {
    // Each source is independent: a failure in one keeps the other's last known list.
    const [dm, inv] = await Promise.allSettled([listUnreadDirectSummary(), listRoomInvites(null)]);
    if (dm.status === 'fulfilled') setItems(dm.value);
    if (inv.status === 'fulfilled') {
      setInvites(inv.value.filter((invite) => invite.direction === 'incoming'));
    }
  }, []);

  useEffect(() => {
    if (!player) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`dm-inbox:${player.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `recipient_id=eq.${player.id}` },
        () => void refresh(),
      )
      .subscribe();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      void supabase.removeChannel(channel);
    };
  }, [player, refresh]);

  // A rise in the total means something new arrived: highlight for a few seconds.
  useEffect(() => {
    if (total > previousTotal.current) {
      setFlash(true);
      const timer = window.setTimeout(() => setFlash(false), FLASH_MS);
      previousTotal.current = total;
      return () => window.clearTimeout(timer);
    }
    previousTotal.current = total;
    return undefined;
  }, [total]);

  async function acceptInvite(invite: RoomInvite) {
    setBusyInviteId(invite.id);
    setActionError(null);
    try {
      const code = await respondRoomInvite(invite.id, true);
      if (!code) throw new Error('Room code not found.');
      const response = await joinRoom(code);
      if (!response.room) throw new Error('The room is not available right now.');
      setOpen(false);
      navigate(roomPath(invite.gameId, response.room.id));
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Could not join the room.');
      await refresh();
    } finally {
      setBusyInviteId(null);
    }
  }

  async function declineInvite(invite: RoomInvite) {
    setBusyInviteId(invite.id);
    setActionError(null);
    try {
      await respondRoomInvite(invite.id, false);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Decline failed.');
    } finally {
      await refresh();
      setBusyInviteId(null);
    }
  }

  if (!player) return null;

  const hasAnything = invites.length > 0 || items.length > 0;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={total > 0 ? `${total} new messages or invites` : 'Messages'}
        aria-expanded={open}
        className={`relative flex size-10 items-center justify-center rounded-full border text-lg transition ${
          total > 0
            ? 'border-[#ff7a45] bg-[#fff1ea] shadow-[0_0_0_4px_rgba(255,122,69,0.18)]'
            : 'border-[rgb(20_30_60/0.14)] bg-white'
        } ${flash ? 'animate-bounce' : ''}`}
      >
        <span aria-hidden="true">✉</span>
        {total > 0 ? (
          <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-[#ff7a45] px-1.5 text-center text-[11px] font-bold leading-5 text-white">
            {total > 99 ? '99+' : total}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[90vw] rounded-2xl bg-white p-3 text-[#16213a] shadow-xl border border-[rgb(20_30_60/0.12)]">
          {actionError ? (
            <p role="alert" className="mb-2 rounded-xl bg-[#fff1ea] px-3 py-2 text-xs text-[#9a3412]">
              {actionError}
            </p>
          ) : null}

          {invites.length > 0 ? (
            <section aria-labelledby="bell-invites-title" className="pb-2">
              <p id="bell-invites-title" className="px-1 pb-2 text-sm font-bold">
                Game invites
              </p>
              <ul className="flex flex-col gap-2">
                {invites.map((invite) => (
                  <li key={invite.id} className="rounded-xl border border-[rgb(20_30_60/0.1)] p-2">
                    <p className="text-sm">
                      <span className="font-semibold">{invite.otherName}</span> invited you to{' '}
                      <span className="font-semibold">{knownGameTitle(invite.gameId)}</span>
                    </p>
                    <p className="text-xs text-[#5b6478]">Room code {invite.roomCode}</p>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        disabled={busyInviteId !== null}
                        onClick={() => void acceptInvite(invite)}
                        className="rounded-full bg-[#ff7a45] px-3 py-1 text-xs font-bold text-white disabled:opacity-60"
                      >
                        {busyInviteId === invite.id ? 'Joining…' : 'Accept'}
                      </button>
                      <button
                        type="button"
                        disabled={busyInviteId !== null}
                        onClick={() => void declineInvite(invite)}
                        className="rounded-full border border-[rgb(20_30_60/0.2)] px-3 py-1 text-xs font-bold text-[#16213a] disabled:opacity-60"
                      >
                        Decline
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {items.length > 0 ? (
            <section aria-labelledby="bell-messages-title">
              <p id="bell-messages-title" className="px-1 pb-2 text-sm font-bold">
                New messages
              </p>
              <ul className="flex flex-col gap-1">
                {items.map((item) => (
                  <li key={item.friendId}>
                    <Link
                      to={`/friends/${item.friendId}/chat`}
                      onClick={() => setOpen(false)}
                      className="flex items-start justify-between gap-2 rounded-xl px-2 py-2 hover:bg-[#f1f4ff]"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{item.displayName}</span>
                        <span className="block truncate text-xs text-[#5b6478]">{item.lastBody}</span>
                      </span>
                      <span className="shrink-0 rounded-full bg-[#ff7a45] px-2 text-xs font-bold leading-5 text-white">
                        {item.unreadCount}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {!hasAnything ? <p className="px-1 py-2 text-sm text-[#5b6478]">No new messages or invites.</p> : null}
        </div>
      ) : null}
    </div>
  );
}
