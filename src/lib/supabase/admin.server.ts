import { createClient } from "@supabase/supabase-js";

import { getSupabaseConfig } from "./config";

/** Server-only client for narrowly scoped operations that RLS intentionally hides. */
export function createSupabaseAdminClient() {
  const { supabaseUrl } = getSupabaseConfig();
  const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim();

  if (!serviceRoleKey) {
    throw new Error("Calendar feeds need the server-only SUPABASE_SERVICE_ROLE_KEY setting.");
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
