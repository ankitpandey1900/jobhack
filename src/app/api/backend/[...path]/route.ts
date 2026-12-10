import { NextRequest, NextResponse } from "next/server";
import { auth } from "../../../../lib/auth";
import { prisma } from "../../../../lib/prisma";
import { verificationRequired } from "../../../../lib/verification";

export const runtime = "nodejs";
type Context = { params: Promise<{ path: string[] }> };

async function proxy(request: NextRequest, context: Context) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session)
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, emailVerified: true, banned: true },
  });
  if (!user || (verificationRequired && !user.emailVerified) || user.banned)
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );

  const { path } = await context.params;
  // Dot segments would let a request climb out of /api/ once the URL is normalized.
  if (path.some((segment) => segment === "." || segment === ".."))
    return NextResponse.json({ error: "Invalid path." }, { status: 400 });
  // State-changing calls must come from this site (cookies alone are not enough).
  const method = request.method;
  const originHeader = request.headers.get("origin");
  if (
    method !== "GET" &&
    method !== "HEAD" &&
    originHeader &&
    originHeader !== request.nextUrl.origin
  )
    return NextResponse.json(
      { error: "Cross-origin request blocked." },
      { status: 403 },
    );
  const origin = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000";
  // Callers already include the leading "api" segment (/api/backend/api/jobs); only that namespace is reachable.
  if (path[0] !== "api")
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  const url = `${origin}/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`;
  // Forward only what the API needs; never the browser's cookies or client-set identity headers.
  const headers = new Headers();
  for (const name of ["content-type", "accept"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const apiToken = process.env.API_BEARER_TOKEN;
  if (!apiToken)
    return NextResponse.json(
      { error: "API proxy is not configured." },
      { status: 503 },
    );
  headers.set("authorization", `Bearer ${apiToken}`);
  headers.set("x-authenticated-user-id", user.id);
  const response = await fetch(url, {
    method,
    headers,
    body:
      method === "GET" || method === "HEAD"
        ? undefined
        : await request.arrayBuffer(),
    cache: "no-store",
    signal: AbortSignal.timeout(60_000),
  }).catch(() => null);
  if (!response)
    return NextResponse.json(
      { error: "The service is unavailable." },
      { status: 502 },
    );
  const responseHeaders = new Headers();
  const contentType = response.headers.get("content-type");
  if (contentType) responseHeaders.set("content-type", contentType);
  responseHeaders.set("cache-control", "no-store");
  return new Response(response.body, {
    status: response.status,
    headers: responseHeaders,
  });
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
