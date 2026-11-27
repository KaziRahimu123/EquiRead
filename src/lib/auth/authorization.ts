import { auth0 } from "@/lib/auth0";
import { createAdminClient } from "@/lib/supabase/server";
import type { UserRole } from "@/types/database";

/**
 * Returns the Auth0 session or null.
 * Use in Server Components and Route Handlers.
 */
export async function getSession() {
  return await auth0.getSession();
}

/**
 * Returns the current user's profile from Supabase, upserted on first visit.
 * Returns null if not authenticated.
 */
export async function getCurrentProfile() {
  const session = await getSession();
  if (!session?.user) return null;

  const db = createAdminClient();
  const sub = session.user.sub as string;

  // First try to find the existing profile
  const { data: existing } = await db
    .from("profiles")
    .select("*")
    .eq("auth0_sub", sub)
    .single();

  if (existing) return existing;

  // Insert on first login
  const { data: created, error } = await db
    .from("profiles")
    .insert({
      auth0_sub: sub,
      email: session.user.email ?? null,
      full_name: session.user.name ?? null,
    })
    .select()
    .single();

  if (error) {
    console.error("[getCurrentProfile] insert error:", error.message);
    return null;
  }

  return created;
}

/**
 * Returns the current user's role, defaulting to "individual".
 */
export async function getCurrentRole(): Promise<UserRole> {
  const profile = await getCurrentProfile();
  return (profile?.role ?? "individual") as UserRole;
}

/**
 * Throws a 403-equivalent error if the current user is not an administrator.
 * Use at the top of administrator-only Server Actions / Route Handlers.
 */
export async function requireAdministrator() {
  const role = await getCurrentRole();
  if (role !== "administrator") {
    throw new Error("Forbidden: administrator access required.");
  }
}
