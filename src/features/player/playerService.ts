import { getSupabaseClient } from '../../services/supabase/client';
import { toPlayer, type Player, type PlayerRow } from './types';
import { validateDisplayName } from './validation';

const playerColumns = 'id, display_name, created_at, last_seen_at';
const invalidSessionCodes = new Set([
  'bad_jwt',
  'invalid_jwt',
  'refresh_token_not_found',
  'session_not_found',
  'user_not_found',
]);

type ErrorDetails = {
  name?: string;
  code?: string;
  status?: number;
  message?: string;
  details?: string;
  hint?: string;
};

function getErrorDetails(error: unknown): ErrorDetails {
  if (!error || typeof error !== 'object') {
    return { message: String(error) };
  }

  const candidate = error as ErrorDetails;
  return {
    name: candidate.name,
    code: candidate.code,
    status: candidate.status,
    message: candidate.message,
    details: candidate.details,
    hint: candidate.hint,
  };
}

function logIdentityFailure(
  operation: string,
  error: unknown,
  state: { hasSession?: boolean; hasUserId?: boolean; recovered?: boolean },
): void {
  if (import.meta.env.DEV) {
    // Never include tokens, session objects, credentials, or display names.
    console.error('[BuddyPlay identity]', {
      operation,
      ...state,
      error: getErrorDetails(error),
    });
  }
}

function isInvalidSessionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;

  const candidate = error as ErrorDetails;
  return (
    (candidate.code !== undefined && invalidSessionCodes.has(candidate.code)) ||
    candidate.name === 'AuthSessionMissingError'
  );
}

function isMissingAuthUserForeignKey(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;

  const candidate = error as ErrorDetails;
  return (
    candidate.code === '23503' &&
    `${candidate.message ?? ''} ${candidate.details ?? ''}`.includes('users')
  );
}

function requireValidName(displayName: string): string {
  const validation = validateDisplayName(displayName);
  if (!validation.valid) {
    throw new Error(validation.error);
  }
  return validation.value;
}

async function clearInvalidLocalSession(operation: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.auth.signOut({ scope: 'local' });

  if (error && !isInvalidSessionError(error)) {
    logIdentityFailure(`${operation}: clear invalid local session`, error, {
      hasSession: true,
      hasUserId: false,
    });
  }
}

async function startAnonymousSession(operation: string): Promise<string> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.signInAnonymously();

  if (error || !data.user?.id) {
    logIdentityFailure(`${operation}: anonymous sign-in`, error, {
      hasSession: Boolean(data.session),
      hasUserId: Boolean(data.user?.id),
    });
    throw new Error(
      'Online play is not ready yet. Please try again in a moment.',
    );
  }

  return data.user.id;
}

async function getValidatedSessionUserId(
  operation: string,
): Promise<string | null> {
  const supabase = getSupabaseClient();
  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();

  if (sessionError) {
    if (isInvalidSessionError(sessionError)) {
      logIdentityFailure(`${operation}: reject stored session`, sessionError, {
        hasSession: true,
        hasUserId: false,
        recovered: true,
      });
      await clearInvalidLocalSession(operation);
      return null;
    }

    logIdentityFailure(`${operation}: read session`, sessionError, {
      hasSession: false,
      hasUserId: false,
    });
    throw new Error('We could not restore your temporary player.');
  }

  const session = sessionData.session;
  if (!session?.user.id) return null;

  const { data, error } = await supabase.auth.getUser();
  if (!error && data.user?.id) return data.user.id;

  if (isInvalidSessionError(error)) {
    logIdentityFailure(`${operation}: validate stored user`, error, {
      hasSession: true,
      hasUserId: true,
      recovered: true,
    });
    await clearInvalidLocalSession(operation);
    return null;
  }

  logIdentityFailure(`${operation}: validate stored user`, error, {
    hasSession: true,
    hasUserId: true,
  });
  throw new Error(
    'We could not verify your temporary player. Please try again.',
  );
}

async function ensureAnonymousUserId(operation: string): Promise<string> {
  const existingUserId = await getValidatedSessionUserId(operation);
  if (existingUserId) return existingUserId;

  return startAnonymousSession(operation);
}

async function writePlayerDisplayName(
  userId: string,
  validName: string,
): Promise<Player> {
  const supabase = getSupabaseClient();
  const { data: existingPlayer, error: lookupError } = await supabase
    .from('players')
    .select(playerColumns)
    .eq('id', userId)
    .maybeSingle<PlayerRow>();

  if (lookupError) {
    throw lookupError;
  }

  const { data, error } = existingPlayer
    ? await supabase
        .from('players')
        .update({
          display_name: validName,
          last_seen_at: new Date().toISOString(),
        })
        .eq('id', userId)
        .select(playerColumns)
        .single<PlayerRow>()
    : await supabase
        .from('players')
        .insert({ id: userId, display_name: validName })
        .select(playerColumns)
        .single<PlayerRow>();

  if (error || !data) {
    throw error ?? new Error('Player write returned no row.');
  }

  return toPlayer(data);
}

export async function loadCurrentPlayer(): Promise<Player | null> {
  const supabase = getSupabaseClient();
  const userId = await getValidatedSessionUserId('restore player');
  if (!userId) return null;

  const { data, error } = await supabase
    .from('players')
    .select(playerColumns)
    .eq('id', userId)
    .maybeSingle<PlayerRow>();

  if (error) {
    logIdentityFailure('restore player: read player row', error, {
      hasSession: true,
      hasUserId: true,
    });
    throw new Error('We could not load your player details.');
  }

  return data ? toPlayer(data) : null;
}

let guestInitialization: Promise<Player> | null = null;

export function createTemporaryPlayer(displayName: string): Promise<Player> {
  if (guestInitialization) return guestInitialization;

  // Re-read the persisted session inside the lock: another tab may have
  // initialized it while this tab was waiting. The SDK's own Auth locks
  // do not cover the complete check, signup and profile-write sequence.
  const initialize = () => initializeTemporaryPlayer(displayName);
  const pending = typeof navigator !== 'undefined' && navigator.locks?.request
    ? navigator.locks.request('buddyplay-guest-initialization', initialize)
    : initialize();
  guestInitialization = pending.finally(() => {
    guestInitialization = null;
  });
  return guestInitialization;
}

async function initializeTemporaryPlayer(
  displayName: string,
): Promise<Player> {
  const validName = requireValidName(displayName);
  let userId = await ensureAnonymousUserId('save display name');

  try {
    return await writePlayerDisplayName(userId, validName);
  } catch (error) {
    if (!isMissingAuthUserForeignKey(error)) {
      logIdentityFailure('save display name: write player row', error, {
        hasSession: true,
        hasUserId: true,
      });
      throw new Error('We could not save your display name. Please try again.');
    }

    // The Auth user can disappear between validation and insert. Clear the
    // orphaned session and retry exactly once with a new anonymous identity.
    logIdentityFailure('save display name: orphaned auth user', error, {
      hasSession: true,
      hasUserId: true,
      recovered: true,
    });
    await clearInvalidLocalSession('save display name');
    userId = await startAnonymousSession('save display name retry');

    try {
      return await writePlayerDisplayName(userId, validName);
    } catch (retryError) {
      logIdentityFailure('save display name: retry player row', retryError, {
        hasSession: true,
        hasUserId: true,
      });
      throw new Error('We could not save your display name. Please try again.');
    }
  }
}

export async function updatePlayerDisplayName(
  displayName: string,
): Promise<Player> {
  const validName = requireValidName(displayName);
  const userId = await getValidatedSessionUserId('update display name');
  if (!userId) throw new Error('Your guest session ended. Please reopen player setup.');
  const supabase = getSupabaseClient();

  const { data, error } = await supabase
    .from('players')
    .update({
      display_name: validName,
      last_seen_at: new Date().toISOString(),
    })
    .eq('id', userId)
    .select(playerColumns)
    .single<PlayerRow>();

  if (error || !data) {
    logIdentityFailure('update display name: write player row', error, {
      hasSession: true,
      hasUserId: Boolean(userId),
    });
    throw new Error('We could not update your display name. Please try again.');
  }

  return toPlayer(data);
}

export async function touchPlayerLastSeen(playerId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('players')
    .update({ last_seen_at: new Date().toISOString() })
    .eq('id', playerId);

  if (error) {
    logIdentityFailure('update player activity', error, {
      hasUserId: Boolean(playerId),
    });
    throw new Error('We could not update your player activity.');
  }
}

// Room and lobby activity will use this heartbeat in a later approved increment.