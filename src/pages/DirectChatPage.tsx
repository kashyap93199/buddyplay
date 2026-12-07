import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { GameLoading } from '../components/GameLoading';
import { usePlayer } from '../features/player/usePlayer';
import { listFriendships, type FriendEntry } from '../features/friends/friendsService';
import {
  canEditMessage,
  MESSAGE_MAX_LENGTH,
  tickState,
  validateMessageBody,
} from '../features/chat/chatRules';
import {
  deleteDirectMessage,
  editDirectMessage,
  sendDirectMessage,
  type DirectMessage,
} from '../features/chat/dmService';
import { useDirectChat } from '../features/chat/useDirectChat';

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function Ticks({ message }: { message: DirectMessage }) {
  const state = tickState(message);
  // Seen is blue. The server only sends seen_at when both sides have read receipts on.
  const label = state === 'seen' ? 'Seen' : state === 'delivered' ? 'Delivered' : 'Sent';
  return (
    <span
      aria-label={label}
      title={label}
      className={`ml-1 text-[11px] ${state === 'seen' ? 'text-white' : 'text-white/70'}`}
    >
      {state === 'sent' ? '✓' : '✓✓'}
    </span>
  );
}

export function DirectChatPage() {
  const { friendId = '' } = useParams<{ friendId: string }>();
  const { player, isLoading: playerLoading } = usePlayer();
  const [friend, setFriend] = useState<FriendEntry | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    listFriendships()
      .then((list) => {
        if (active) setFriend(list.find((entry) => entry.otherId === friendId && entry.status === 'accepted') ?? null);
      })
      .catch(() => {
        if (active) setFriend(null);
      });
    return () => {
      active = false;
    };
  }, [friendId]);

  if (playerLoading || friend === undefined || !player) {
    return (
      <main className="pd-game bp-page flex min-h-dvh items-center justify-center px-6">
        <GameLoading label="Opening chat…" />
      </main>
    );
  }

  if (friend === null) {
    return (
      <main className="pd-game bp-page flex min-h-dvh items-center justify-center px-5 py-10">
        <section className="pd-panel w-full max-w-md rounded-3xl p-6 text-center">
          <h1 className="text-xl font-bold text-[#16213a]">Chat is not available</h1>
          <p className="mt-3 text-sm text-[#5b6478]">Chat is only available with friends.</p>
          <Link to="/friends" className="bp-link mt-6 inline-block">
            Back to Friends
          </Link>
        </section>
      </main>
    );
  }

  return <DirectChatView meId={player.id} friend={friend} />;
}

function DirectChatView({ meId, friend }: { meId: string; friend: FriendEntry }) {
  const { messages, isLoading, error, friendTyping, reload, sendTyping } = useDirectChat(meId, friend.otherId);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [replyTo, setReplyTo] = useState<DirectMessage | null>(null);
  const now = Date.now();

  async function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = validateMessageBody(draft);
    if (!checked.valid) {
      setActionError(checked.error);
      return;
    }
    setSending(true);
    setActionError(null);
    try {
      await sendDirectMessage(friend.otherId, checked.value, replyTo?.id ?? null);
      setDraft('');
      setReplyTo(null);
      await reload();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Message not sent.');
    } finally {
      setSending(false);
    }
  }

  async function handleSaveEdit(message: DirectMessage) {
    const checked = validateMessageBody(editDraft);
    if (!checked.valid) {
      setActionError(checked.error);
      return;
    }
    setActionError(null);
    try {
      await editDirectMessage(message.id, checked.value);
      setEditingId(null);
      await reload();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Edit failed.');
    }
  }

  async function handleDelete(message: DirectMessage, scope: 'me' | 'everyone') {
    setActionError(null);
    try {
      await deleteDirectMessage(message.id, scope);
      await reload();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Delete failed.');
    }
  }

  return (
    <main className="pd-game bp-page px-5 py-6 sm:px-8 sm:py-8">
      <div className="bp-enter mx-auto flex w-full max-w-lg flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <Link to="/friends" className="bp-link">
            <span aria-hidden="true">←</span> Friends
          </Link>
          <p className="truncate font-semibold text-[#16213a]">{friend.displayName}</p>
        </div>

        {error ? <Alert tone="error">{error}</Alert> : null}
        {actionError ? <Alert tone="error">{actionError}</Alert> : null}

        <section className="pd-panel flex min-h-[50vh] flex-col gap-2 rounded-3xl p-4" aria-live="polite">
          {isLoading ? (
            <p className="text-sm text-[#5b6478]">Loading messages…</p>
          ) : messages.length === 0 ? (
            <p className="text-sm text-[#5b6478]">No messages yet. Send the first one.</p>
          ) : (
            messages.map((message) => {
              const mine = message.senderId === meId;
              const editable = canEditMessage(message.createdAt, mine, now);
              return (
                <div key={message.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm break-words ${
                      mine
                        ? 'bg-[#2457e8] text-white'
                        : 'bg-white text-[#16213a] border border-[rgb(20_30_60/0.12)]'
                    }`}
                  >
                    {editingId === message.id ? (
                      <form
                        className="flex flex-col gap-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void handleSaveEdit(message);
                        }}
                      >
                        <input
                          className="bp-input"
                          value={editDraft}
                          maxLength={MESSAGE_MAX_LENGTH}
                          onChange={(event) => setEditDraft(event.target.value)}
                          aria-label="Edit message"
                        />
                        <div className="flex gap-2">
                          <Button type="submit" variant="secondary">
                            Save
                          </Button>
                          <Button type="button" variant="secondary" onClick={() => setEditingId(null)}>
                            Cancel
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <>
                        {message.replyToId ? (
                          <div
                            className={`mb-1 rounded-xl border-l-4 px-2 py-1 text-xs break-words ${
                              mine ? 'border-white/70 bg-white/15' : 'border-[#2457e8] bg-[#f1f4ff] text-[#16213a]'
                            }`}
                          >
                            {message.replyBody ?? 'The message being replied to is no longer available.'}
                          </div>
                        ) : null}
                        <span>{message.body}</span>
                        <span className="ml-2 text-[11px] opacity-70">
                          {timeLabel(message.createdAt)}
                          {message.editedAt ? ' · edited' : ''}
                        </span>
                        {mine ? <Ticks message={message} /> : null}
                      </>
                    )}
                  </div>

                  {editingId !== message.id ? (
                    <div className="mt-1 flex flex-wrap gap-3 text-xs">
                      <button
                        type="button"
                        className="text-[#2457e8] underline"
                        onClick={() => {
                          setReplyTo(message);
                          document.getElementById('dm-input')?.focus();
                        }}
                      >
                        Reply
                      </button>
                      {editable ? (
                        <button
                          type="button"
                          className="text-[#5b6478] underline"
                          onClick={() => {
                            setEditingId(message.id);
                            setEditDraft(message.body);
                          }}
                        >
                          Edit
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="text-[#5b6478] underline"
                        onClick={() => void handleDelete(message, 'me')}
                      >
                        Delete for me
                      </button>
                      {mine ? (
                        <button
                          type="button"
                          className="text-[var(--color-bp-danger)] underline"
                          onClick={() => void handleDelete(message, 'everyone')}
                        >
                          Delete for everyone
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
          {friendTyping ? <p className="text-xs text-[#5b6478]">typing…</p> : null}
        </section>

        {replyTo ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-white px-3 py-2 text-sm text-[#16213a] border border-[rgb(20_30_60/0.12)]">
            <span className="min-w-0 truncate">
              <span className="font-semibold">Reply: </span>
              {replyTo.body}
            </span>
            <button
              type="button"
              aria-label="Cancel reply"
              className="shrink-0 text-lg leading-none text-[#5b6478]"
              onClick={() => setReplyTo(null)}
            >
              ×
            </button>
          </div>
        ) : null}

        <form onSubmit={handleSend} className="flex gap-2">
          <label htmlFor="dm-input" className="sr-only">
            Message
          </label>
          <input
            id="dm-input"
            className="bp-input min-w-0 flex-1"
            value={draft}
            maxLength={MESSAGE_MAX_LENGTH}
            placeholder="Type a message"
            autoComplete="off"
            onChange={(event) => {
              setDraft(event.target.value);
              sendTyping();
            }}
          />
          <Button type="submit" variant="secondary" isLoading={sending} disabled={draft.trim().length === 0}>
            Send
          </Button>
        </form>
      </div>
    </main>
  );
}
