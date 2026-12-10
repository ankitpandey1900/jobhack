import { NextRequest, NextResponse } from "next/server";
import { auth } from "../../../../lib/auth";

export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session)
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  return NextResponse.json(
    { user: session.user },
    { headers: { "cache-control": "no-store" } },
  );
}
