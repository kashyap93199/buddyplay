import { getSupabaseClient } from '../../services/supabase/client';
import { toPlayer, type Player, type PlayerRow } from './types';
import { validateDisplayName } from './validation';

const playerColumns = 'id, display_name, created_at, last_seen_at';

function requireValidName(displayName: string): string {
  const validation = validateDisplayName(displayName);
  if (!validation.valid) {
    throw new Error(validation.error);
  }
  return validation.value;
}

export async function loadCurrentPlayer(): Promise<Player | null> {
  const supabase = getSupabaseClient();
  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();

  if (sessionError) {
    throw new Error('We could not restore your temporary player.');
  }

  const userId = sessionData.session?.user.id;
  if (!userId) return null;

  const { data, error } = await supabase
    .from('players')
    .select(playerColumns)
    .eq('id', userId)
    .maybeSingle<PlayerRow>();

  if (error) {
    throw new Error('We could not load your player details.');
  }

  return data ? toPlayer(data) : null;
}

export async function createTemporaryPlayer(
  displayName: string,
): Promise<Player> {
  const validName = requireValidName(displayName);
  const supabase = getSupabaseClient();

  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();

  if (sessionError) {
    throw new Error('We could not start your temporary player.');
  }

  let userId = sessionData.session?.user.id;

  if (!userId) {
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error || !data.user) {
      throw new Error(
        'Online play is not ready yet. Please try again in a moment.',
      );
    }
    userId = data.user.id;
  }

  const { data: existingPlayer, error: lookupError } = await supabase
    .from('players')
    .select(playerColumns)
    .eq('id', userId)
    .maybeSingle<PlayerRow>();

  if (lookupError) {
    throw new Error('We could not save your display name. Please try again.');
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
    throw new Error('We could not save your display name. Please try again.');
  }

  return toPlayer(data);
}

export async function updatePlayerDisplayName(
  displayName: string,
): Promise<Player> {
  const validName = requireValidName(displayName);
  const supabase = getSupabaseClient();
  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();

  const userId = sessionData.session?.user.id;
  if (sessionError || !userId) {
    throw new Error('Your temporary player is not available. Start again.');
  }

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
    throw new Error('We could not update your player activity.');
  }
}

// Room and lobby activity will use this heartbeat in a later approved increment.