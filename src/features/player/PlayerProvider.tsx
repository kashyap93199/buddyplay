import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { isSupabaseConfigured } from '../../services/supabase/client';
import { PlayerContext, type PlayerContextValue } from './PlayerContext';
import {
  createTemporaryPlayer,
  loadCurrentPlayer,
  touchPlayerLastSeen,
  updatePlayerDisplayName,
} from './playerService';
import type { Player } from './types';

type PlayerProviderProps = {
  children: ReactNode;
};

export function PlayerProvider({ children }: PlayerProviderProps) {
  const [player, setPlayer] = useState<Player | null>(null);
  const [isLoading, setIsLoading] = useState(isSupabaseConfigured);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let active = true;

    loadCurrentPlayer()
      .then((restoredPlayer) => {
        if (active) setPlayer(restoredPlayer);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'We could not restore your temporary player.',
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [restoreAttempt]);

  const retryRestoringPlayer = useCallback(() => {
    setError(null);
    setIsLoading(true);
    setRestoreAttempt((attempt) => attempt + 1);
  }, []);

  const saveDisplayName = useCallback(
    async (displayName: string) => {
      setError(null);
      try {
        const savedPlayer = player
          ? await updatePlayerDisplayName(displayName)
          : await createTemporaryPlayer(displayName);

        setPlayer(savedPlayer);
        return savedPlayer;
      } catch (cause) {
        const message =
          cause instanceof Error
            ? cause.message
            : 'We could not save your display name.';
        setError(message);
        throw cause;
      }
    },
    [player],
  );

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo<PlayerContextValue>(
    () => ({
      player,
      isLoading,
      error,
      saveDisplayName,
      retryRestoringPlayer,
      clearError,
    }),
    [
      player,
      isLoading,
      error,
      saveDisplayName,
      retryRestoringPlayer,
      clearError,
    ],
  );

  return (
    <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>
  );
}
