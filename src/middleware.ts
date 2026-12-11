import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Better Auth owns its API responses. In particular, signup, sign-in,
  // verification, and recovery requests commonly arrive without a session.
  // Redirecting them to a page turns JSON auth responses into HTML/redirects.
  if (path.startsWith("/api/auth/")) return NextResponse.next();
  if (
    path === "/login" ||
    path === "/register" ||
    path === "/forgot-password" ||
    path === "/reset-password"
  )
    return NextResponse.next();

  // This is an optimistic redirect only. Protected data is validated against the
  // database in the API proxy and again by Fastify on every request.
  if (getSessionCookie(request)) return NextResponse.next();

  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.search = "";
  loginUrl.searchParams.set("next", path);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:png|jpg|svg|css|js)$).*)",
  ],
};
