import { Auth0Client } from "@auth0/nextjs-auth0/server";
import { NextResponse } from "next/server";

const appBaseUrl = process.env.APP_BASE_URL ?? "http://localhost:3000";

function redirectTo(path: string) {
  return NextResponse.redirect(new URL(path, appBaseUrl));
}

export const auth0 = new Auth0Client({
  domain: process.env.AUTH0_DOMAIN!,
  clientId: process.env.AUTH0_CLIENT_ID!,
  clientSecret: process.env.AUTH0_CLIENT_SECRET!,
  appBaseUrl,
  secret: process.env.AUTH0_SECRET!,
  authorizationParameters: {
    scope: "openid profile email",
  },

  /**
   * onCallback — called after every Auth0 authorization response.
   *
   * Cases:
   *  1. error=null + session  → successful login  → redirect to returnTo or /
   *  2. access_denied         → user cancelled    → redirect to home silently
   *  3. missing/invalid state → expired link      → /auth/error?reason=expired
   *  4. any other failure     → /auth/error?reason=failed
   */
  onCallback(error, ctx, session) {
    // ── 1. Successful login ──────────────────────────────────────────────────
    if (!error && session) {
      return Promise.resolve(redirectTo(ctx.returnTo ?? "/"));
    }

    // ── Determine error codes ────────────────────────────────────────────────
    // AuthorizationError nests the OAuth2 code inside .cause.code
    const causeCode =
      (error as { cause?: { code?: string } } | null)?.cause?.code ?? "";
    const topCode = error?.code ?? "";

    // ── 2. User declined / cancelled authorisation ───────────────────────────
    if (causeCode === "access_denied" || topCode === "access_denied") {
      return Promise.resolve(redirectTo("/"));
    }

    // ── 3. Expired or invalid state (stale link, back-button after logout) ───
    if (topCode.includes("state")) {
      return Promise.resolve(redirectTo("/auth/error?reason=expired"));
    }

    // ── 4. All other failures ────────────────────────────────────────────────
    return Promise.resolve(redirectTo("/auth/error?reason=failed"));
  },
});
