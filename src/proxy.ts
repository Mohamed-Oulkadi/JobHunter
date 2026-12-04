import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Optimistically gates protected workspace routes before rendering Server Components.
 * Authoritative database session validation always runs in requireSession().
 * Cron endpoints (/api/cron/poll-watchers) remain excluded for Bearer-token worker calls.
 */
export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/cron/")) {
    return NextResponse.next();
  }

  const sessionCookie = getSessionCookie(request);

  if (!sessionCookie) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/contacts",
    "/contacts/:path*",
    "/analytics",
    "/analytics/:path*",
    "/watchers",
    "/watchers/:path*",
    "/documents",
    "/documents/:path*",
    "/profile",
    "/profile/:path*",
    "/settings",
    "/settings/:path*",
  ],
};
