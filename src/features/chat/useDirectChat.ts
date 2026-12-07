import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseClient } from '../../services/supabase/client';
import {
  listDirectMessages,
  markDirectMessagesRead,
  markDirectMessagesSeen,
  type DirectMessage,
} from './dmService';

const TYPING_HOLD_MS = 3_000;
const TYPING_SEND_EVERY_MS = 2_000;

// Private channel per friend pair. Access is checked by the realtime.messages policy
// (can_use_dm_topic), so only the two friends can join.
export function directTopic(a: string, b: string): string {
  const [low, high] = a < b ? [a, b] : [b, a];
  return `dm:${low}:${high}`;
}

export function useDirectChat(meId: string, friendId: string) {
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [friendTyping, setFriendTyping] = useState(false);
  const channelRef = useRef<ReturnType<ReturnType<typeof getSupabaseClient>['channel']> | null>(null);
  const typingTimer = useRef<number | undefined>(undefined);
  const lastTypingSent = useRef(0);

  const reload = useCallback(async () => {
    try {
      const next = await listDirectMessages(friendId);
      setMessages(next);
      setError(null);
      // Mark the friend's messages as seen while this chat is open and visible.
      if (document.visibilityState === 'visible') {
        // Clears the notification bell for this friend, even when read receipts are off.
        await markDirectMessagesRead(friendId);
        if (next.some((m) => m.senderId === friendId && !m.seenAt)) {
          await markDirectMessagesSeen(friendId);
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Messages could not be loaded.');
    } finally {
      setIsLoading(false);
    }
  }, [friendId]);

  useEffect(() => {
    setIsLoading(true);
    setMessages([]);
    void reload();

    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(directTopic(meId, friendId), { config: { private: true } })
      // Row changes for this pair. The server already filters rows by participant.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'direct_messages', filter: `sender_id=eq.${meId}` }, () => void reload())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'direct_messages', filter: `recipient_id=eq.${meId}` }, () => void reload())
      .on('broadcast', { event: 'typing' }, (payload) => {
        const from = (payload.payload as { from?: string } | undefined)?.from;
        if (from !== friendId) return;
        setFriendTyping(true);
        window.clearTimeout(typingTimer.current);
        typingTimer.current = window.setTimeout(() => setFriendTyping(false), TYPING_HOLD_MS);
      })
      .subscribe();

    channelRef.current = channel;
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reload();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.clearTimeout(typingTimer.current);
      setFriendTyping(false);
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [meId, friendId, reload]);

  const sendTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingSent.current < TYPING_SEND_EVERY_MS) return;
    lastTypingSent.current = now;
    void channelRef.current?.send({ type: 'broadcast', event: 'typing', payload: { from: meId } });
  }, [meId]);

  return { messages, isLoading, error, friendTyping, reload, sendTyping };
}
