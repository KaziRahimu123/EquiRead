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
  limit = 50
): Promise<AuditRow[]> {
  const db = createAdminClient();

  // Step 1: Fetch lightweight columns without the large TOASTed `findings` JSONB blob
  const { data: baseRows, error } = await db
    .from("accessibility_audits")
    .select("id, target_url, audit_type, is_private, created_at")
    .eq("auth0_sub", auth0Sub)
    .order("created_at", { ascending: false })
    .limit(limit)
    .abortSignal(AbortSignal.timeout(4000));

  if (error) {
    console.error("[getRecentAudits] query error:", error.message);
    return [];
  }

  const rows = (baseRows ?? []).map((r) => ({
    ...r,
    findings: {} as Json,
  })) as AuditRow[];

  // Step 2: Hydrate `findings` concurrently with strict timeouts so /dashboard
  // always finishes well within Vercel's serverless function timeout.
  const websiteRows = rows
    .filter((r) => !r.audit_type.startsWith("document") && !r.audit_type.startsWith("image"))
    .slice(0, 20);
  const mediaRows = rows
    .filter((r) => r.audit_type.startsWith("document") || r.audit_type.startsWith("image"))
    .slice(0, 8);

  const hydrateRow = async (row: AuditRow, timeoutMs: number) => {
    try {
      const { data: detail, error: detailErr } = await db
        .from("accessibility_audits")
        .select("findings")
        .eq("id", row.id)
        .abortSignal(AbortSignal.timeout(timeoutMs))
        .single();
      if (!detailErr && detail?.findings) {
        row.findings = detail.findings as Json;
      }
    } catch {
      // Leave empty summary if an individual blob times out
    }
  };

  await Promise.all([
    ...websiteRows.map((r) => hydrateRow(r, 3500)),
    ...mediaRows.map((r) => hydrateRow(r, 3000)),
  ]);

  return rows;
}
