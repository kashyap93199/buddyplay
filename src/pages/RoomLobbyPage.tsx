import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { BuddyPlayLogo } from '../components/BuddyPlayLogo';
import { Button } from '../components/Button';
import { GameLoading } from '../components/GameLoading';
import { RoomInvitePanel } from '../components/RoomInvitePanel';
import {
  ConnectionPill,
  InitialsAvatar,
  SectionHeading,
} from '../components/PlayerCard';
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
      <main className="pd-game pd-game--multiplayer bp-page flex min-h-dvh items-center justify-center px-6">
        <GameLoading label="Opening the room…" />
      </main>
    );
  }

  if (!room) {
    return (
      <main className="pd-game pd-game--multiplayer bp-page flex min-h-dvh items-center justify-center px-5 py-10">
        <section className="bp-panel w-full max-w-md rounded-3xl p-6 text-center sm:p-8">
          <div className="flex justify-center">
            <BuddyPlayLogo />
          </div>
          <h1 className="mt-6 text-2xl font-extrabold tracking-[-0.035em] text-[var(--color-bp-text)]">
            Room not available
          </h1>
          <p className="mt-3 text-sm leading-6 text-[var(--color-bp-muted)]">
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
    <main className="pd-game pd-game--multiplayer bp-page px-5 py-6 sm:px-8 sm:py-8">
      <div className="bp-enter mx-auto w-full max-w-xl">
        <nav className="flex items-center justify-between gap-4">
          <BuddyPlayLogo compact />
          <ConnectionPill
            state={connectionState}
            label={connectionLabel(connectionState)}
          />
        </nav>

        <header className="mt-8 text-center">
          <span className="bp-badge bp-badge-violet">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-[var(--color-bp-primary)]"
            />
            Private lobby
          </span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-[-0.04em] text-[var(--color-bp-text)] sm:text-4xl">
            Your room is ready
          </h1>
          <p className="mt-2 text-sm text-[var(--color-bp-muted)]">
            Share the code and wait for your buddy.
          </p>
        </header>

        <section
          className="bp-panel relative mt-7 overflow-hidden rounded-3xl p-6 text-center sm:p-8"
          aria-labelledby="room-code-label"
        >
          <span
            aria-hidden="true"
            className="absolute -right-12 -top-12 size-40 rounded-full bg-[var(--color-bp-primary)] opacity-[0.09] blur-3xl"
          />
          <span
            aria-hidden="true"
            className="absolute -bottom-16 -left-12 size-40 rounded-full bg-[var(--color-bp-cyan)] opacity-[0.055] blur-3xl"
          />

          <div className="relative">
            <p
              id="room-code-label"
              className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--color-bp-subtle)]"
            >
              Room code
            </p>
            <p className="bp-room-code mt-4 select-all">
              {room.code}
            </p>
            <p className="mt-3 text-xs text-[var(--color-bp-muted)]">
              Your buddy enters this code to join the room.
            </p>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <Button type="button" variant="secondary" onClick={handleCopy}>
                Copy code
              </Button>
              <Button type="button" variant="secondary" onClick={handleShare}>
                Share invite
              </Button>
            </div>

            <p
              className="mt-3 min-h-6 text-sm font-medium text-[var(--color-bp-success)]"
              role="status"
            >
              {copyMessage}
            </p>
          </div>
        </section>

        {error ? (
          <div className="mt-5">
            <Alert tone="error">{error}</Alert>
          </div>
        ) : null}

        <RoomInvitePanel
          roomId={room.id}
          memberIds={members.map((member) => member.playerId)}
          roomOpen={room.status === 'CREATED' || room.status === 'WAITING' || room.status === 'READY'}
          isFull={members.length >= room.capacity}
        />

        <section
          className="bp-panel mt-5 rounded-3xl p-5 sm:p-6"
          aria-labelledby="players-heading"
        >
          <SectionHeading
            title="Players"
            action={
              <span className="bp-badge bp-badge-violet">
                {members.length}/{room.capacity}
              </span>
            }
          />
          <h2 id="players-heading" className="sr-only">
            Players
          </h2>

          <ul className="mt-4 space-y-3">
            {members.map((member) => (
              <li
                key={member.playerId}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 transition-colors ${
                  member.playerId === player?.id
                    ? 'border-[rgb(121_87_255/0.3)] bg-[rgb(121_87_255/0.08)]'
                    : 'border-[var(--color-bp-border)] bg-[rgb(8_11_22/0.34)]'
                }`}
              >
                <InitialsAvatar
                  name={member.displayName}
                  className="size-11 text-sm"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-bold text-[var(--color-bp-text)]">
                      {member.displayName}
                      {member.playerId === player?.id ? ' (you)' : ''}
                    </span>
                    {member.role === 'host' ? (
                      <span className="bp-badge bp-badge-violet">Host</span>
                    ) : null}
                  </span>
                  <span className="mt-1 flex items-center gap-1.5 text-xs text-[var(--color-bp-subtle)]">
                    <span
                      aria-hidden="true"
                      className={`size-1.5 rounded-full ${
                        member.connectionStatus === 'online'
                          ? 'bg-[var(--color-bp-success)] shadow-[0_0_8px_rgb(74_222_128/0.45)]'
                          : 'bg-[var(--color-bp-subtle)]'
                      }`}
                    />
                    {member.role === 'host' ? 'Host' : 'Player'} ·{' '}
                    {member.connectionStatus === 'online'
                      ? 'Online'
                      : 'Offline'}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--color-bp-subtle)]"
                >
                  {member.playerId === player?.id ? 'You' : 'Ready'}
                </span>
              </li>
            ))}

            {members.length < room.capacity ? (
              <li className="rounded-2xl border border-dashed border-[var(--color-bp-border-strong)] bg-[rgb(8_11_22/0.2)] px-4 py-6 text-center">
                <span
                  aria-hidden="true"
                  className="mx-auto flex size-10 items-center justify-center rounded-xl border border-[var(--color-bp-border)] bg-[rgb(25_35_58/0.55)] text-[var(--color-bp-subtle)]"
                >
                  <svg
                    className="size-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="1.6"
                  >
                    <path
                      d="M12 5v14M5 12h14"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
                <p className="mt-3 text-sm font-semibold text-[var(--color-bp-muted)]">
                  Waiting for your buddy to join…
                </p>
                <p className="mt-1 text-xs text-[var(--color-bp-subtle)]">
                  Share the room code above.
                </p>
              </li>
            ) : null}
          </ul>

          <p className="mt-4 text-center text-sm text-[var(--color-bp-muted)]">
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
          {room.status === 'EXPIRED' ? (
            <Button
              type="button"
              onClick={() => navigate('/rooms', { replace: true })}
              className="w-full"
            >
              Back to rooms
            </Button>
          ) : null}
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
              <span aria-hidden="true">→</span>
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
          <p className="mt-4 text-center text-sm text-[var(--color-bp-subtle)]">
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
      <main className="pd-game pd-game--multiplayer bp-page flex min-h-dvh items-center justify-center px-6">
        <GameLoading label="Getting your player ready…" />
      </main>
    );
  }

  if (!player) {
    return <Navigate to="/login" replace state={{ from: '/rooms' }} />;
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