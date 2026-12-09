import { NextRequest, NextResponse } from "next/server";
import { auth0 } from "./lib/auth0";

const PUBLIC_PATHS = new Set(["/"]);

function withCorsHeaders(res: NextResponse, origin: string | null): NextResponse {
  if (origin) {
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Vary", "Origin");
  } else {
    res.headers.set("Access-Control-Allow-Origin", "*");
  }
  res.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-EquiRead-Client");
  return res;
}

async function verifyMobileBearerToken(
  authHeader: string | null
): Promise<string | null> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  const domain = process.env.AUTH0_DOMAIN;
  if (!token || !domain) return null;

  try {
    const res = await fetch(`https://${domain}/userinfo`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { sub?: string };
    return typeof data?.sub === "string" && data.sub ? data.sub : null;
  } catch {
    return null;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const origin = request.headers.get("origin");

  // 0. Allow CORS preflight for mobile/Capacitor API requests
  if (pathname.startsWith("/api/") && request.method === "OPTIONS") {
    return withCorsHeaders(new NextResponse(null, { status: 204 }), origin);
  }

  // 1. Let Auth0 SDK handle /auth/login, /auth/callback, /auth/logout, /auth/profile
  if (pathname.startsWith("/auth")) {
    return auth0.middleware(request);
  }

  // 2. Allow unauthenticated visitors on the homepage ("/") only
  if (PUBLIC_PATHS.has(pathname)) {
    return auth0.middleware(request);
  }

  // 3. Support mobile app access on public tool /api/* routes (never /api/admin or /api/audits)
  const mobileClient = request.headers.get("x-equiread-client");
  if (
    mobileClient === "com.equiread.app" &&
    (pathname === "/api/reader" || pathname.startsWith("/api/accessibility/"))
  ) {
    return withCorsHeaders(NextResponse.next(), origin);
  }

  // 4. Support authenticated mobile Bearer tokens on non-admin /api/* routes
  if (pathname.startsWith("/api/") && !pathname.startsWith("/api/admin")) {
    const mobileSub = await verifyMobileBearerToken(
      request.headers.get("authorization")
    );
    if (mobileSub) {
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set("x-equiread-mobile-sub", mobileSub);
      return withCorsHeaders(
        NextResponse.next({ request: { headers: requestHeaders } }),
        origin
      );
    }
  }

  // 4. Require a valid Auth0 session for every other page (/about, /accessibility/*, /reader, /dashboard, /settings) and /api/*
  const session = await auth0.getSession(request);

  if (!session?.user) {
    if (pathname.startsWith("/api/")) {
      return withCorsHeaders(
        NextResponse.json(
          { error: "Authentication required. Please sign in to use EquiRead." },
          { status: 401 }
        ),
        origin
      );
    }

    const loginUrl = new URL("/auth/login", request.url);
    loginUrl.searchParams.set("returnTo", pathname + request.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  return auth0.middleware(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|sitemap.xml|robots.txt).*)",
  ],
};
