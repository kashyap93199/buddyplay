import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { LoadingState } from '../components/LoadingState';
import { RoomLobbyProvider } from '../features/lobby/RoomLobbyProvider';
import { useRoomLobby } from '../features/lobby/useRoomLobby';
import { usePlayer } from '../features/player/usePlayer';

function connectionLabel(state: string): string {
  switch (state) {
    case 'live':
      return 'Live';
    case 'reconnecting':
      return 'Reconnecting…';
    case 'error':
      return 'Connection issue';
    default:
      return 'Connecting…';
  }
}

function LobbyContent() {
  const {
    room,
    members,
    host,
    isLoading,
    isStarting,
    isLeaving,
    connectionState,
    error,
    startGame,
    leaveCurrentRoom,
  } = useRoomLobby();
  const { player } = usePlayer();
  const navigate = useNavigate();
  const [copyMessage, setCopyMessage] = useState('');

  const isHost = player?.id === room?.hostId;
  const canStart = isHost && room?.status === 'READY' && members.length === 2;
  const matchPath = room?.currentMatchId
    ? `/rooms/${room.id}/game`
    : null;

  useEffect(() => {
    if (room?.status === 'PLAYING' && matchPath) {
      navigate(matchPath, { replace: true });
    }
  }, [matchPath, navigate, room?.status]);

  async function handleCopy() {
    if (!room) return;

    try {
      await navigator.clipboard.writeText(room.code);
      setCopyMessage('Room code copied.');
    } catch {
      setCopyMessage(`Room code: ${room.code}`);
    }
  }

  async function handleShare() {
    if (!room) return;

    const shareUrl = `${window.location.origin}/rooms/join/${room.code}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: 'Join my BuddyPlay room',
          text: `Join my BuddyPlay room with code ${room.code}.`,
          url: shareUrl,
        });
        setCopyMessage('Invite shared.');
      } else {
        await navigator.clipboard.writeText(shareUrl);
        setCopyMessage('Invite link copied.');
      }
    } catch {
      setCopyMessage(`Invite code: ${room.code}`);
    }
  }

  async function handleLeave() {
    const left = await leaveCurrentRoom();
    if (left) navigate('/rooms', { replace: true });
  }

  if (isLoading) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6">
        <LoadingState label="Opening the room…" />
      </main>
    );
  }

  if (!room) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-5 py-10">
        <section className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
          <p className="text-sm font-bold text-indigo-600">BuddyPlay</p>
          <h1 className="mt-3 text-2xl font-bold text-slate-900">
            Room not available
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            This room may have expired or you may no longer be a member.
          </p>
          <Button className="mt-6 w-full" onClick={() => navigate('/rooms')}>
            Back to rooms
          </Button>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-8 sm:px-8">
      <div className="mx-auto w-full max-w-xl">
        <header className="text-center">
          <p className="text-sm font-bold text-indigo-600">BuddyPlay</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Your room is ready
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Share the code and wait for your buddy.
          </p>
        </header>

        <section
          className="mt-6 rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8"
          aria-labelledby="room-code-label"
        >
          <p
            id="room-code-label"
            className="text-sm font-semibold text-slate-600"
          >
            Room code
          </p>
          <p className="mt-2 select-all text-4xl font-extrabold tracking-[0.22em] text-indigo-600 sm:text-5xl">
            {room.code}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <Button type="button" variant="secondary" onClick={handleCopy}>
              Copy code
            </Button>
            <Button type="button" variant="secondary" onClick={handleShare}>
              Share invite
            </Button>
          </div>

          <p className="mt-3 min-h-6 text-sm text-emerald-700" role="status">
            {copyMessage}
          </p>

          <div className="mt-3 flex items-center justify-center gap-2 text-sm text-slate-500">
            <span
              aria-hidden="true"
              className={`size-2 rounded-full ${
                connectionState === 'live'
                  ? 'bg-emerald-500'
                  : connectionState === 'error'
                    ? 'bg-red-500'
                    : 'bg-amber-500'
              }`}
            />
            <span>{connectionLabel(connectionState)}</span>
          </div>
        </section>

        {error ? (
          <div className="mt-5">
            <Alert tone="error">{error}</Alert>
          </div>
        ) : null}

        <section
          className="mt-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
          aria-labelledby="players-heading"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id="players-heading" className="text-lg font-bold text-slate-900">
              Players
            </h2>
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
              {members.length}/{room.capacity}
            </span>
          </div>

          <ul className="mt-4 space-y-3">
            {members.map((member) => (
              <li
                key={member.playerId}
                className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3"
              >
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700"
                >
                  {member.displayName.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-900">
                    {member.displayName}
                    {member.playerId === player?.id ? ' (you)' : ''}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {member.role === 'host' ? 'Host' : 'Player'} ·{' '}
                    {member.connectionStatus === 'online'
                      ? 'Online'
                      : 'Offline'}
                  </span>
                </span>
                {member.role === 'host' ? (
                  <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-bold text-indigo-700">
                    Host
                  </span>
                ) : null}
              </li>
            ))}

            {members.length < room.capacity ? (
              <li className="rounded-lg border border-dashed border-slate-300 px-4 py-5 text-center text-sm text-slate-500">
                Waiting for your buddy to join…
              </li>
            ) : null}
          </ul>

          <p className="mt-4 text-center text-sm text-slate-500">
            {room.status === 'WAITING'
              ? 'Waiting for a second player.'
              : room.status === 'READY'
                ? 'Both players are here. The host can start.'
                : room.status === 'PLAYING'
                  ? 'The game is starting…'
                  : room.status === 'EXPIRED'
                    ? 'This room has expired.'
                    : 'Room status updated.'}
          </p>
        </section>

        <div className="mt-5 space-y-3">
          {isHost ? (
            <Button
              type="button"
              isLoading={isStarting}
              loadingLabel="Starting…"
              disabled={!canStart || isLeaving}
              onClick={() => void startGame()}
              className="w-full"
            >
              Start Game
            </Button>
          ) : null}

          <Button
            type="button"
            variant="secondary"
            isLoading={isLeaving}
            loadingLabel="Leaving…"
            disabled={isStarting}
            onClick={() => void handleLeave()}
            className="w-full"
          >
            Leave Room
          </Button>
        </div>

        {host && host.playerId !== player?.id ? (
          <p className="mt-4 text-center text-sm text-slate-500">
            {host.displayName} is the host.
          </p>
        ) : null}
      </div>
    </main>
  );
}

export function RoomLobbyPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const { player, isLoading } = usePlayer();

  if (isLoading) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6">
        <LoadingState label="Getting your player ready…" />
      </main>
    );
  }

  if (!player) {
    return <Navigate to="/setup" replace state={{ from: '/rooms' }} />;
  }

  if (!roomId) {
    return <Navigate to="/rooms" replace />;
  }

  return (
    <RoomLobbyProvider key={roomId} roomId={roomId}>
      <LobbyContent />
    </RoomLobbyProvider>
  );
}
