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

// Password reset with a security question (no email, no OTP).
// One request: username + question id (1-5, the same one picked at signup) + answer + new password.
// The stored question is never sent to the client. A wrong question or answer counts as a wrong try;
// 5 wrong tries lock reset for 15 minutes (enforced in account_verify_answer).
serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const body = await req.json().catch(() => null);
  const username = String(body?.username ?? '').trim().toLowerCase();
  if (!USERNAME.test(username)) return json({ error: 'invalid_username' }, 400);

  const questionId = Number(body?.questionId);
  if (!Number.isInteger(questionId) || questionId < 1 || questionId > 5) {
    return json({ error: 'invalid_question' }, 400);
  }

  const answer = String(body?.answer ?? '');
  const newPassword = String(body?.newPassword ?? '');
  if (answer.trim().length < 2 || answer.length > 60) return json({ error: 'invalid_answer' }, 401);
  if (newPassword.length < 8 || newPassword.length > 72) return json({ error: 'weak_password' }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data, error } = await admin.rpc('account_verify_answer', {
    p_username: username,
    p_question_id: questionId,
    p_answer: answer,
  });
  if (error) return json({ error: 'server_error' }, 500);

  if (!data?.ok) {
    if (data?.code === 'locked') {
      return json({ error: 'locked', message: 'Too many wrong answers. Try again in 15 minutes.' }, 429);
    }
    return json({ error: 'invalid_answer' }, 401);
  }

  const { error: updateError } = await admin.auth.admin.updateUserById(data.user_id, { password: newPassword });
  if (updateError) return json({ error: 'server_error' }, 500);
  return json({ ok: true });
});
