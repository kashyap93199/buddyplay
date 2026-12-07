import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

let client: SupabaseClient | undefined;

export function getSupabaseUrl(): string {
  if (!supabaseUrl) {
    throw new Error('BuddyPlay online play is not configured. Add VITE_SUPABASE_URL.');
  }
  return supabaseUrl;
}

export function getSupabaseAnonKey(): string {
  if (!supabaseAnonKey) {
    throw new Error('BuddyPlay online play is not configured. Add VITE_SUPABASE_ANON_KEY.');
  }
  return supabaseAnonKey;
}

export function getSupabaseClient(): SupabaseClient {
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      'BuddyPlay online play is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to the environment.',
    );
  }

  // New storage key: browsers that still hold the old anonymous guest session
  // do not get picked up as a logged-in account.
  client ??= createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: false,
      persistSession: true,
      storageKey: 'buddyplay-auth',
    },
  });

  return client;
}
