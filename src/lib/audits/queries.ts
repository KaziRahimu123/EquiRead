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
  limit = 30
): Promise<AuditRow[]> {
  const db = createAdminClient();

  // Step 1: Fetch lightweight columns without the large TOASTed `findings` JSONB blob
  const { data: baseRows, error } = await db
    .from("accessibility_audits")
    .select("id, target_url, audit_type, is_private, created_at")
    .eq("auth0_sub", auth0Sub)
    .order("created_at", { ascending: false })
    .limit(limit)
    .abortSignal(AbortSignal.timeout(2500));

  if (error) {
    console.error("[getRecentAudits] query error:", error.message);
    return [];
  }

  const rows = (baseRows ?? []).map((r) => ({
    ...r,
    findings: {} as Json,
  })) as AuditRow[];

  // Step 2: Hydrate `findings` concurrently with a hard 1.8s total race cap
  // so /dashboard always finishes in under 5 seconds even on cold serverless starts.
  const websiteRows = rows
    .filter((r) => !r.audit_type.startsWith("document") && !r.audit_type.startsWith("image"))
    .slice(0, 15);
  const mediaRows = rows
    .filter((r) => r.audit_type.startsWith("document") || r.audit_type.startsWith("image"))
    .slice(0, 6);

  const hydrateRow = async (row: AuditRow) => {
    try {
      const { data: detail, error: detailErr } = await db
        .from("accessibility_audits")
        .select("findings")
        .eq("id", row.id)
        .abortSignal(AbortSignal.timeout(3000))
        .single();
      if (!detailErr && detail?.findings) {
        row.findings = detail.findings as Json;
      }
    } catch {
      // Leave empty summary if an individual blob times out
    }
  };

  await Promise.race([
    Promise.all([
      ...websiteRows.map((r) => hydrateRow(r)),
      ...mediaRows.map((r) => hydrateRow(r)),
    ]),
    new Promise<void>((resolve) => setTimeout(resolve, 3000)),
  ]);

  return rows;
}
