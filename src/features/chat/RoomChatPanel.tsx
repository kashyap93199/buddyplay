import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { getSupabaseClient } from '../../services/supabase/client';
import { MESSAGE_MAX_LENGTH, validateMessageBody } from './chatRules';
import { listRoomChat, sendRoomChat, type RoomChatMessage } from './roomChatService';

const FALLBACK_REFRESH_MS = 20_000;

// Match chat for seated players only (RPC checks the seat). A round button opens a popup;
// messages show the sender's name, and a badge counts messages that arrived while it was closed.
export function RoomChatPanel({ matchId, meId }: { matchId: string; meId: string }) {
  const [messages, setMessages] = useState<RoomChatMessage[]>([]);
  const [open, setOpen] = useState(false);
  const [seenCount, setSeenCount] = useState(0);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  const reload = useCallback(async () => {
    try {
      setMessages(await listRoomChat(matchId));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chat could not be loaded.');
    }
  }, [matchId]);

  useEffect(() => {
    void reload();
    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`room-chat:${matchId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'room_chat_messages', filter: `match_id=eq.${matchId}` },
        () => void reload(),
      )
      .subscribe();
    // Fallback if a realtime event is missed.
    const timer = window.setInterval(() => void reload(), FALLBACK_REFRESH_MS);
    return () => {
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [matchId, reload]);

  // While the popup is open, every message counts as seen.
  useEffect(() => {
    if (open) setSeenCount(messages.length);
  }, [open, messages.length]);

  useEffect(() => {
    const list = listRef.current;
    if (open && list) list.scrollTop = list.scrollHeight;
  }, [open, messages.length]);

  const unread = open ? 0 : Math.max(0, messages.length - seenCount);

  async function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = validateMessageBody(draft);
    if (!checked.valid) {
      setError(checked.error);
      return;
    }
    setSending(true);
    setError(null);
    try {
      await sendRoomChat(matchId, checked.value);
      setDraft('');
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Message not sent.');
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={open ? 'Close match chat' : 'Open match chat'}
        aria-expanded={open}
        aria-controls="match-chat-popup"
        className="fixed bottom-5 right-5 z-40 flex size-14 items-center justify-center rounded-full bg-[#2457e8] text-2xl text-white shadow-lg"
      >
        <span aria-hidden="true">💬</span>
        {unread > 0 ? (
          <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-[#ff7a45] px-1.5 text-center text-[11px] font-bold leading-5 text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <section
          id="match-chat-popup"
          aria-labelledby="room-chat-heading"
          className="fixed bottom-24 right-5 z-40 flex max-h-[70vh] w-[min(22rem,calc(100vw-2.5rem))] flex-col rounded-3xl border border-[rgb(20_30_60/0.12)] bg-white p-4 text-[#16213a] shadow-2xl"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id="room-chat-heading" className="text-base font-bold">
              Match chat
            </h2>
            <button
              type="button"
              aria-label="Close chat"
              onClick={() => setOpen(false)}
              className="text-xl leading-none text-[#5b6478]"
            >
              ×
            </button>
          </div>

          {error ? (
            <div className="mt-2">
              <Alert tone="error">{error}</Alert>
            </div>
          ) : null}

          <ul ref={listRef} className="mt-3 flex min-h-40 flex-1 flex-col gap-2 overflow-y-auto" aria-live="polite">
            {messages.length === 0 ? (
              <li className="text-sm text-[#5b6478]">No messages yet.</li>
            ) : (
              messages.map((message) => {
                const mine = message.senderId === meId;
                return (
                  <li
                    key={message.id}
                    className={`flex max-w-[85%] flex-col ${mine ? 'items-end self-end' : 'items-start self-start'}`}
                  >
                    {mine ? null : (
                      <span className="px-1 text-[11px] font-semibold text-[#5b6478]">{message.senderName}</span>
                    )}
                    <span
                      className={`rounded-2xl px-3 py-2 text-sm break-words ${
                        mine
                          ? 'bg-[#2457e8] text-white'
                          : 'border border-[rgb(20_30_60/0.12)] bg-[#f1f4ff] text-[#16213a]'
                      }`}
                    >
                      {message.body}
                    </span>
                  </li>
                );
              })
            )}
          </ul>

          <form onSubmit={handleSend} className="mt-3 flex gap-2">
            <label htmlFor="room-chat-input" className="sr-only">
              Message
            </label>
            <input
              id="room-chat-input"
              className="bp-input min-w-0 flex-1"
              value={draft}
              maxLength={MESSAGE_MAX_LENGTH}
              placeholder="Type a message"
              onChange={(event) => setDraft(event.target.value)}
              autoComplete="off"
            />
            <Button type="submit" variant="secondary" isLoading={sending} disabled={draft.trim().length === 0}>
              Send
            </Button>
          </form>
        </section>
      ) : null}
    </>
  );
}
