/**
 * GET /api/audits/recent
 *
 * Returns the authenticated user's 10 most recent website audits.
 * Uses Auth0 session — returns 401 if unauthenticated.
 */

import { NextResponse } from "next/server";
import { auth0 } from "@/lib/auth0";
import { getRecentAudits } from "@/lib/audits/queries";

export async function GET(): Promise<NextResponse> {
  const session = await auth0.getSession();
  if (!session?.user?.sub) {
    return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  }

  const allAudits = await getRecentAudits(session.user.sub as string, 30);
  const audits = allAudits.filter((a) => a.audit_type !== "document").slice(0, 10);
  return NextResponse.json({ audits });
}
