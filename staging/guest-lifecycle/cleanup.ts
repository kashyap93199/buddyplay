// Staging artifact only. No cron, deployment config, or enabled delete path.
import { createClient } from 'npm:@supabase/supabase-js@2';

const reply = (body: unknown, status = 200) => Response.json(body, { status });
Deno.serve(async (request) => {
  const token = Deno.env.get('GUEST_CLEANUP_SECRET');
  if (request.method !== 'POST' || !token || request.headers.get('authorization') !== `Bearer ${token}`) {
    return reply({ error: 'unauthorized' }, 401);
  }
  const runId = crypto.randomUUID();
  // Intentionally fixed for this review. A separate reviewed release is required
  // to wire the destructive handler, even if a caller sends dryRun: false.
  const dryRun = true;
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: candidates, error } = await admin.rpc('guest_cleanup_candidates', { p_limit: 50 });
  if (error) {
    console.error(JSON.stringify({ event: 'guest_cleanup_query_failed', runId, dryRun, code: error.code }));
    return reply({ runId, error: 'cleanup_query_failed' }, 500);
  }
  console.log(JSON.stringify({ event: 'guest_cleanup_report', runId, dryRun, candidates: candidates.length, deleted: 0 }));
  return reply({ runId, dryRun, candidates, deleted: 0 });
});

// Review-only destructive worker. Never called by the handler above.
export async function deleteClaimedGuest(admin: ReturnType<typeof createClient>, playerId: string) {
  const { data: claimed, error: claimError } = await admin.rpc('claim_guest_cleanup', { p_id: playerId });
  if (claimError) return 'claim_failed';
  if (!claimed) return 'not_eligible';
  const { data, error } = await admin.auth.admin.getUserById(playerId);
  if (error) return error.status === 404 ? 'already_absent' : 'retry_auth_lookup';
  if (data.user?.id !== playerId || data.user.is_anonymous !== true) return 'protected';
  const { error: deleteError } = await admin.auth.admin.deleteUser(playerId, false);
  return !deleteError ? 'deleted' : deleteError.status === 404 ? 'already_absent' : 'retry_delete';
}
