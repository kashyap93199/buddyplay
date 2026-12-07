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

// Username + password login. The email never leaves the server.
serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const body = await req.json().catch(() => null);
  const username = String(body?.username ?? '').trim().toLowerCase();
  const password = String(body?.password ?? '');
  const captchaToken = typeof body?.captchaToken === 'string' ? body.captchaToken : undefined;

  if (!USERNAME.test(username) || !password) {
    return json({ error: 'invalid_credentials' }, 401);
  }

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: player } = await admin
    .from('players')
    .select('id')
    .eq('username_key', username)
    .maybeSingle();
  if (!player) return json({ error: 'invalid_credentials' }, 401);

  const { data: authUser, error: userError } = await admin.auth.admin.getUserById(player.id);
  if (userError || !authUser.user?.email) return json({ error: 'invalid_credentials' }, 401);

  const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await anon.auth.signInWithPassword({
    email: authUser.user.email,
    password,
    options: captchaToken ? { captchaToken } : undefined,
  });

  if (error || !data.session) {
    return json({ error: 'invalid_credentials' }, 401);
  }

  const s = data.session;
  return json({
    session: {
      access_token: s.access_token,
      refresh_token: s.refresh_token,
      expires_in: s.expires_in,
      expires_at: s.expires_at,
      token_type: s.token_type,
      user: { id: s.user.id },
    },
  });
});
