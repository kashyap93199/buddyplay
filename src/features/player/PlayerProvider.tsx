import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getSupabaseClient, isSupabaseConfigured } from '../../services/supabase/client';
import { PlayerContext, type PlayerContextValue } from './PlayerContext';
import {
  loadCurrentPlayer,
  logInAccount,
  setReadReceipts as saveReadReceipts,
  signOutAccount,
  signUpAccount,
  touchPresence,
  updatePlayerDisplayName,
  uploadAvatar,
  type SignUpInput,
} from './playerService';
import type { Player } from './types';

type PlayerProviderProps = {
  children: ReactNode;
};

const PRESENCE_INTERVAL_MS = 60_000;

function messageOf(cause: unknown, fallback: string): string {
  return cause instanceof Error ? cause.message : fallback;
}

export function PlayerProvider({ children }: PlayerProviderProps) {
  const [player, setPlayer] = useState<Player | null>(null);
  const [isLoading, setIsLoading] = useState(isSupabaseConfigured);
  const [error, setError] = useState<string | null>(null);

  // Restore the session on load, and clear the player when the session ends elsewhere.
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let active = true;
    loadCurrentPlayer()
      .then((restored) => {
        if (active) setPlayer(restored);
      })
      .catch((cause: unknown) => {
        if (active) setError(messageOf(cause, 'Could not restore your session.'));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    const { data } = getSupabaseClient().auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && active) setPlayer(null);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  // "Online" for friends means a heartbeat in the last couple of minutes.
  useEffect(() => {
    if (!player) return;
    touchPresence().catch(() => undefined);
    const timer = window.setInterval(() => {
      touchPresence().catch(() => undefined);
    }, PRESENCE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [player?.id]);

  const run = useCallback(async <T,>(task: () => Promise<T>, fallback: string): Promise<T> => {
    setError(null);
    try {
      return await task();
    } catch (cause) {
      const message = messageOf(cause, fallback);
      setError(message);
      throw cause;
    }
  }, []);

  const signUp = useCallback(
    async (input: SignUpInput) => {
      const saved = await run(() => signUpAccount(input), 'Could not create your account.');
      setPlayer(saved);
      return saved;
    },
    [run],
  );

  const logIn = useCallback(
    async (username: string, password: string) => {
      const loggedIn = await run(() => logInAccount(username, password), 'Could not log in.');
      setPlayer(loggedIn);
      return loggedIn;
    },
    [run],
  );

  const logOut = useCallback(async () => {
    await run(() => signOutAccount(), 'Could not log out.');
    setPlayer(null);
  }, [run]);

  const updateDisplayName = useCallback(
    async (displayName: string) => {
      const updated = await run(() => updatePlayerDisplayName(displayName), 'Could not save display name.');
      setPlayer(updated);
      return updated;
    },
    [run],
  );

  const changeAvatar = useCallback(
    async (file: File) => {
      const updated = await run(() => uploadAvatar(file), 'Could not save photo.');
      setPlayer(updated);
      return updated;
    },
    [run],
  );

  const setReadReceipts = useCallback(
    async (enabled: boolean) => {
      await run(() => saveReadReceipts(enabled), 'Could not save setting.');
      setPlayer((current) => (current ? { ...current, readReceipts: enabled } : current));
    },
    [run],
  );

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo<PlayerContextValue>(
    () => ({
      player,
      isLoading,
      error,
      signUp,
      logIn,
      logOut,
      updateDisplayName,
      changeAvatar,
      setReadReceipts,
      clearError,
    }),
    [player, isLoading, error, signUp, logIn, logOut, updateDisplayName, changeAvatar, setReadReceipts, clearError],
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}
