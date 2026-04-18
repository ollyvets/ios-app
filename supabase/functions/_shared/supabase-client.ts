// Shared supabase client factory for edge functions.
//
// Disables session/auth-token auto-refresh because service-role and anon
// usage inside request handlers doesn't need either; the auto-refresh
// interval otherwise leaks across Deno test boundaries.

import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.103.0";

const DEFAULT_AUTH_OPTIONS = {
  auth: { autoRefreshToken: false, persistSession: false },
} as const;

export function createServiceClient(url: string, serviceRoleKey: string): SupabaseClient {
  return createClient(url, serviceRoleKey, DEFAULT_AUTH_OPTIONS);
}

export function createUserClient(url: string, anonKey: string, jwt: string): SupabaseClient {
  return createClient(url, anonKey, {
    ...DEFAULT_AUTH_OPTIONS,
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}
