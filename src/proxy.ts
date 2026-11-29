import { NextRequest, NextResponse } from "next/server";
import { auth0 } from "./lib/auth0";

const PUBLIC_PATHS = new Set(["/"]);

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Let Auth0 SDK handle /auth/login, /auth/callback, /auth/logout, /auth/profile
  if (pathname.startsWith("/auth")) {
    return auth0.middleware(request);
  }

  // 2. Allow unauthenticated visitors on the homepage ("/") only
  if (PUBLIC_PATHS.has(pathname)) {
    return auth0.middleware(request);
  }

  // 3. Require a valid Auth0 session for every other page (/about, /accessibility/*, /reader, /dashboard, /settings) and /api/*
  const session = await auth0.getSession(request);

  if (!session?.user) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Authentication required. Please sign in to use EquiRead." },
        { status: 401 }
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