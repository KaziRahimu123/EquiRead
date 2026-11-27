import { NextResponse } from "next/server";
import { getSession, requireAdministrator } from "@/lib/auth/authorization";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * GET /api/admin/findings
 * Returns all private accessibility findings. Administrators only.
 */
export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  }

  try {
    await requireAdministrator();
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = createAdminClient();
  const { data, error } = await db
    .from("accessibility_audits")
    .select("*")
    .eq("is_private", true)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ findings: data });
}
