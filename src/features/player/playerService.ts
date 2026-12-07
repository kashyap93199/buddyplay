import {
  getSupabaseAnonKey,
  getSupabaseClient,
  getSupabaseUrl,
} from '../../services/supabase/client';
import { getCaptchaToken } from './captcha';
import { compressAvatar } from './avatar';
import { toPlayer, type Player, type PlayerRow } from './types';
import {
  validateDisplayName,
  validateEmail,
  validatePassword,
  validateSecurityAnswer,
  validateSecurityQuestionId,
  validateUsername,
} from './validation';

const playerColumns = 'id, username, display_name, avatar_path, read_receipts, created_at, last_seen_at';

export type SignUpInput = {
  username: string;
  displayName: string;
  email: string;
  password: string;
  securityQuestionId: number;
  securityAnswer: string;
};

type FunctionResult<T> = { status: number; data: T & { error?: string } };

// Calls one of our edge functions. Errors come back as { error: code } with an HTTP status.
async function callFunction<T>(
  name: string,
  body: Record<string, unknown>,
  accessToken?: string,
): Promise<FunctionResult<T>> {
  const response = await fetch(`${getSupabaseUrl()}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: getSupabaseAnonKey(),
      Authorization: `Bearer ${accessToken ?? getSupabaseAnonKey()}`,
    },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  return { status: response.status, data };
}

function signUpErrorMessage(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('already registered') || lower.includes('already exists')) {
    return 'An account with this email already exists. Log in.';
  }
  if (lower.includes('captcha')) {
    return 'Security check failed. Refresh the page and try again.';
  }
  if (lower.includes('rate limit') || lower.includes('too many')) {
    return 'Too many attempts. Please try again later.';
  }
  return 'Could not create your account. Please try again.';
}

function profileErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'username_taken':
      return 'This username is taken. Choose another one.';
    case 'invalid_username':
      return 'Username is not in a valid format.';
    case 'invalid_display_name':
      return 'Display name is not valid.';
    case 'invalid_question':
      return 'Security question is not valid.';
    case 'invalid_answer':
      return 'Security answer is not valid.';
    case 'not_signed_in':
      return 'Your session has expired. Please log in again.';
    default:
      return 'Profile could not be saved. Please try again.';
  }
}

async function loadProfileRow(userId: string): Promise<PlayerRow | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('players')
    .select(playerColumns)
    .eq('id', userId)
    .maybeSingle<PlayerRow>();
  if (error) throw new Error('Profile could not be loaded. Please try again later.');
  return data;
}

export async function loadCurrentPlayer(): Promise<Player | null> {
  const supabase = getSupabaseClient();
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    await supabase.auth.signOut({ scope: 'local' });
    return null;
  }
  const userId = sessionData.session?.user.id;
  if (!userId) return null;

  const row = await loadProfileRow(userId);
  return row ? toPlayer(row) : null;
}

// Email signup, then the profile (username, display name, hashed security answer) is saved
// by the complete-signup function. If a previous attempt left a session without a profile,
// the same email is not created again; only the profile step runs.
export async function signUpAccount(input: SignUpInput): Promise<Player> {
  const username = validateUsername(input.username);
  if (!username.valid) throw new Error(username.error);
  const displayName = validateDisplayName(input.displayName);
  if (!displayName.valid) throw new Error(displayName.error);
  const email = validateEmail(input.email);
  if (!email.valid) throw new Error(email.error);
  const password = validatePassword(input.password);
  if (!password.valid) throw new Error(password.error);
  const question = validateSecurityQuestionId(input.securityQuestionId);
  if (!question.valid) throw new Error(question.error);
  const answer = validateSecurityAnswer(input.securityAnswer);
  if (!answer.valid) throw new Error(answer.error);

  const supabase = getSupabaseClient();
  const { data: sessionData } = await supabase.auth.getSession();
  let accessToken = sessionData.session?.access_token;

  if (!accessToken) {
    const { data: available, error: availableError } = await supabase.rpc('username_available', {
      p_username: username.value,
    });
    if (availableError) throw new Error('Could not check the username. Please try again.');
    if (available === false) throw new Error('This username is taken. Choose another one.');

    const captchaToken = await getCaptchaToken();
    const { data, error } = await supabase.auth.signUp({
      email: email.value,
      password: password.value,
      options: { captchaToken },
    });
    if (error) throw new Error(signUpErrorMessage(error.message));
    if (!data.session) throw new Error('Your account was created, but login failed. Log in from the login page.');
    accessToken = data.session.access_token;
  }

  const result = await callFunction<{ ok?: boolean }>(
    'complete-signup',
    {
      username: username.value,
      displayName: displayName.value,
      questionId: question.value,
      answer: answer.value,
    },
    accessToken,
  );
  if (result.status !== 200) {
    throw new Error(profileErrorMessage(result.data.error));
  }

  const player = await loadCurrentPlayer();
  if (!player) throw new Error('Profile saved, but the login could not be refreshed. Refresh the page.');
  return player;
}

export async function logInAccount(username: string, password: string): Promise<Player> {
  const normalized = username.trim().toLowerCase();
  if (!normalized || !password) throw new Error('Enter your username and password.');

  const captchaToken = await getCaptchaToken();
  const result = await callFunction<{ session?: Record<string, unknown> }>('auth-login', {
    username: normalized,
    password,
    captchaToken,
  });

  if (result.status === 429) {
    throw new Error('Too many attempts. Please try again later.');
  }
  if (result.status !== 200 || !result.data.session) {
    throw new Error('Username or password is incorrect.');
  }

  const session = result.data.session as {
    access_token: string;
    refresh_token: string;
  };
  const supabase = getSupabaseClient();
  const { error } = await supabase.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  });
  if (error) throw new Error('Could not save your login. Please try again.');

  const player = await loadCurrentPlayer();
  if (!player) throw new Error("This account's profile is incomplete. Please create a new account.");
  return player;
}

export async function signOutAccount(): Promise<void> {
  const { error } = await getSupabaseClient().auth.signOut();
  if (error) throw new Error('Could not log out. Please try again.');
}

// Reset: the user picks the same question they picked at signup, types the answer, and sets a new password.
export async function resetPasswordWithAnswer(input: {
  username: string;
  questionId: number;
  answer: string;
  newPassword: string;
}): Promise<void> {
  const username = validateUsername(input.username);
  if (!username.valid) throw new Error(username.error);
  const question = validateSecurityQuestionId(input.questionId);
  if (!question.valid) throw new Error(question.error);
  const answer = validateSecurityAnswer(input.answer);
  if (!answer.valid) throw new Error(answer.error);
  const password = validatePassword(input.newPassword);
  if (!password.valid) throw new Error(password.error);

  const result = await callFunction<{ ok?: boolean }>('auth-reset', {
    action: 'reset',
    username: username.value,
    questionId: question.value,
    answer: answer.value,
    newPassword: password.value,
  });

  if (result.status === 429) {
    throw new Error('Too many failed attempts. Try again in 15 minutes.');
  }
  // Same message for a wrong question and a wrong answer, so the account cannot be probed.
  if (result.status === 401) throw new Error('Security question or answer is incorrect.');
  if (result.status !== 200) throw new Error('Password reset failed. Please try again.');
}

export async function updatePlayerDisplayName(displayName: string): Promise<Player> {
  const validation = validateDisplayName(displayName);
  if (!validation.valid) throw new Error(validation.error);

  const supabase = getSupabaseClient();
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) throw new Error('Please log in first.');

  const { data, error } = await supabase
    .from('players')
    .update({ display_name: validation.value })
    .eq('id', userId)
    .select(playerColumns)
    .single<PlayerRow>();
  if (error || !data) throw new Error('Could not save display name. Please try again.');

  const player = toPlayer(data);
  if (!player) throw new Error('Profile is incomplete.');
  return player;
}

export async function uploadAvatar(file: File): Promise<Player> {
  const blob = await compressAvatar(file);

  const supabase = getSupabaseClient();
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) throw new Error('Please log in first.');

  const path = `${userId}/avatar.jpg`;
  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(path, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '300' });
  if (uploadError) throw new Error('Photo upload failed. Please try again.');

  // Saved through an owner-checked RPC (clients have no direct write access to avatar_path).
  const { error: saveError } = await supabase.rpc('set_avatar_path', { p_path: path });
  if (saveError) throw new Error('Could not save photo. Please try again.');

  const { data, error } = await supabase
    .from('players')
    .select(playerColumns)
    .eq('id', userId)
    .single<PlayerRow>();
  if (error || !data) throw new Error('Could not save photo. Please try again.');

  const player = toPlayer(data);
  if (!player) throw new Error('Profile is incomplete.');
  // The file path stays the same (one file per user, so storage does not grow).
  // A version query makes the browser show the new photo right away.
  return { ...player, avatarUrl: player.avatarUrl ? `${player.avatarUrl}?v=${Date.now()}` : null };
}

export async function setReadReceipts(enabled: boolean): Promise<void> {
  const { error } = await getSupabaseClient().rpc('set_read_receipts', { p_enabled: enabled });
  if (error) throw new Error('Could not save setting. Please try again.');
}

export async function touchPresence(): Promise<void> {
  await getSupabaseClient().rpc('touch_presence');
}
