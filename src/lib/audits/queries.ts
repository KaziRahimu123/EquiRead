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
  limit = 100
): Promise<AuditRow[]> {
  const db = createAdminClient();

  // Step 1: Fetch lightweight columns without the large TOASTed `findings` JSONB blob
  const { data: baseRows, error } = await db
    .from("accessibility_audits")
    .select("id, target_url, audit_type, is_private, created_at")
    .eq("auth0_sub", auth0Sub)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("[getRecentAudits] query error:", error.message);
    return [];
  }

  const rows = (baseRows ?? []).map((r) => ({
    ...r,
    findings: {} as Json,
  })) as AuditRow[];

  // Step 2: Hydrate `findings` for website audits first in gentle batches of 6 (with 1 retry)
  // so they never contend with heavy document/image blobs or hit Postgres statement_timeout.
  const websiteRows = rows.filter(
    (r) => !r.audit_type.startsWith("document") && !r.audit_type.startsWith("image")
  );
  const mediaRows = rows
    .filter((r) => r.audit_type.startsWith("document") || r.audit_type.startsWith("image"))
    .slice(0, 12);

  const hydrateRow = async (row: AuditRow, retries = 1) => {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const { data: detail, error: detailErr } = await db
          .from("accessibility_audits")
          .select("findings")
          .eq("id", row.id)
          .single();
        if (!detailErr && detail?.findings) {
          row.findings = detail.findings as Json;
          return;
        }
      } catch {
        // retry on transient failure
      }
    }
  };

  for (let i = 0; i < websiteRows.length; i += 6) {
    await Promise.all(websiteRows.slice(i, i + 6).map((r) => hydrateRow(r, 1)));
  }

  for (let i = 0; i < mediaRows.length; i += 3) {
    await Promise.all(mediaRows.slice(i, i + 3).map((r) => hydrateRow(r, 0)));
  }

  return rows;
}
