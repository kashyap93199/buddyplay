import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });

const USERNAME = /^[a-z0-9_]{3,20}$/;

// Browser origins allowed to call this function. Requests without an Origin header
// (server-to-server, curl) are not affected by CORS.
const ALLOWED_ORIGIN_PATTERNS: RegExp[] = [
  /^https?:\/\/localhost(:\d+)?$/,
  /^https?:\/\/127\.0\.0\.1(:\d+)?$/,
  /^https:\/\/\d+-[a-z0-9]+\.e2b\.app$/,
];
// Production site origin, set as the APP_ORIGIN secret before going live.
const APP_ORIGIN = Deno.env.get('APP_ORIGIN')?.trim() || null;

function withCors(req: Request, res: Response): Response {
  const headers = new Headers(res.headers);
  const origin = req.headers.get('origin');
  headers.set('Vary', 'Origin');
  headers.set('Access-Control-Allow-Headers', 'authorization, x-client-info, apikey, content-type');
  headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  const allowedOrigin =
    origin !== null &&
    ((APP_ORIGIN !== null && origin === APP_ORIGIN) ||
      ALLOWED_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin)))
      ? origin
      : null;
  if (allowedOrigin !== null) headers.set('Access-Control-Allow-Origin', allowedOrigin);
  else headers.delete('Access-Control-Allow-Origin');
  return new Response(res.body, { status: res.status, headers });
}

const serve = (handler: (req: Request) => Promise<Response>) =>
  Deno.serve(async (req: Request) => withCors(req, await handler(req)));

// Called right after email signup. Saves username, display name and the hashed security answer.
serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt) return json({ error: 'not_signed_in' }, 401);

  const body = await req.json().catch(() => null);
  const username = String(body?.username ?? '').trim();
  const displayName = String(body?.displayName ?? '').trim();
  const questionId = Number(body?.questionId);
  const answer = String(body?.answer ?? '').trim();

  if (!USERNAME.test(username.toLowerCase()) || username !== username.toLowerCase()) {
    return json({ error: 'invalid_username' }, 400);
  }
  if (displayName.length < 1 || displayName.length > 20) return json({ error: 'invalid_display_name' }, 400);
  // Fixed list of 5 questions (ids 1-5). The text lives in the app; only the id is stored.
  if (!Number.isInteger(questionId) || questionId < 1 || questionId > 5) return json({ error: 'invalid_question' }, 400);
  if (answer.length < 2 || answer.length > 60) return json({ error: 'invalid_answer' }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: userData, error: userError } = await admin.auth.getUser(jwt);
  if (userError || !userData.user) return json({ error: 'not_signed_in' }, 401);
  const userId = userData.user.id;

  const { data: existing } = await admin.from('players').select('username').eq('id', userId).maybeSingle();
  if (existing?.username) return json({ error: 'already_has_profile' }, 409);

  const { error } = await admin.rpc('account_create_profile', {
    p_user_id: userId,
    p_username: username,
    p_display_name: displayName,
    p_question_id: questionId,
    p_answer: answer,
  });

  if (error) {
    if (error.code === '23505') return json({ error: 'username_taken' }, 409);
    if (error.code === '22023') return json({ error: 'invalid_question' }, 400);
    return json({ error: 'server_error' }, 500);
  }

  return json({ ok: true, userId });
});
