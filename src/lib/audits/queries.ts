/**
 * Audit query helpers — server-only.
 *
 * All reads use the admin client so RLS is bypassed server-side;
 * the caller is responsible for ensuring the user is authenticated.
 */

import { createAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

export interface AuditRow {
  id: string;
  target_url: string | null;
  audit_type: string;
  findings: Json;
  is_private: boolean;
  created_at: string;
}

/**
 * Returns the most recent website audits for a given Auth0 subject.
 * Returns an empty array when the user has no audits or on error.
 */
export async function getRecentAudits(
  auth0Sub: string,
  limit = 200
): Promise<AuditRow[]> {
  const db = createAdminClient();
  const { data, error } = await db
    .from("accessibility_audits")
    .select("id, target_url, audit_type, findings, is_private, created_at")
    .eq("auth0_sub", auth0Sub)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("[getRecentAudits] query error:", error.message);
    return [];
  }

  return (data ?? []) as AuditRow[];
}
