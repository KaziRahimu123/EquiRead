/**
 * GET /api/audits/recent
 *
 * Returns the authenticated user's 10 most recent website audits (lightweight,
 * without base64 screenshot payloads so the sidebar always loads quickly).
 * Pass ?id=<auditId> to fetch the full audit payload including spotlight images.
 * Uses Auth0 session — returns 401 if unauthenticated.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth0 } from "@/lib/auth0";
import { createAdminClient } from "@/lib/supabase/server";

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const session = await auth0.getSession();
    if (!session?.user?.sub) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const auth0Sub = session.user.sub as string;
    const db = createAdminClient();
    const auditId = req.nextUrl.searchParams.get("id");

    // Fetch a single full audit (including spotlight screenshots) on demand
    if (auditId) {
      const { data, error } = await db
        .from("accessibility_audits")
        .select("id, target_url, audit_type, findings, is_private, created_at")
        .eq("id", auditId)
        .eq("auth0_sub", auth0Sub)
        .maybeSingle();

      if (error) {
        console.error("[/api/audits/recent?id] error:", error.message);
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      if (!data) {
        return NextResponse.json({ error: "Audit not found" }, { status: 404 });
      }
      return NextResponse.json({ audit: data });
    }

    // Fetch only lightweight metadata for the 10 most recent website audits
    // (never transfer multi-MB findings/screenshot JSONB blobs for the sidebar list).
    const { data, error } = await db
      .from("accessibility_audits")
      .select("id, target_url, audit_type, is_private, created_at")
      .eq("auth0_sub", auth0Sub)
      .neq("audit_type", "document")
      .neq("audit_type", "image")
      .order("created_at", { ascending: false })
      .limit(10);

    if (error) {
      console.error("[/api/audits/recent] query error:", error.message);
      return NextResponse.json({ audits: [] });
    }

    return NextResponse.json({ audits: data ?? [] });
  } catch (err) {
    console.error("[/api/audits/recent] unexpected error:", err);
    return NextResponse.json({ audits: [] });
  }
}
