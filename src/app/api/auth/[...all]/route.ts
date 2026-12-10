import { timingSafeEqual } from "node:crypto";
import { toNextJsHandler } from "better-auth/next-js";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "../../../../lib/auth";
import { verificationRequired } from "../../../../lib/verification";

export const runtime = "nodejs";
const handlers = toNextJsHandler(auth);

export const GET = handlers.GET;
export async function POST(request: NextRequest) {
  const path = new URL(request.url).pathname;
  const hasMailer = Boolean(
    process.env.RESEND_API_KEY &&
    process.env.AUTH_EMAIL_FROM &&
    process.env.APP_BASE_URL,
  );
  if (
    path.endsWith("/sign-up/email") &&
    process.env.ALLOW_USER_REGISTRATION !== "true"
  )
    return NextResponse.json(
      { message: "Account registration is currently closed." },
      { status: 403 },
    );
  const inviteCode = process.env.INVITE_CODE;
  if (path.endsWith("/sign-up/email") && inviteCode) {
    const given = Buffer.from(request.headers.get("x-invite-code") ?? "");
    const expected = Buffer.from(inviteCode);
    if (given.length !== expected.length || !timingSafeEqual(given, expected))
      return NextResponse.json(
        { message: "A valid invite code is required." },
        { status: 403 },
      );
  }
  if (
    (path.endsWith("/request-password-reset") ||
      path.endsWith("/send-verification-email") ||
      (verificationRequired && path.endsWith("/sign-up/email"))) &&
    !hasMailer
  )
    return NextResponse.json(
      { message: "Email delivery is not configured on this server." },
      { status: 503 },
    );
  return handlers.POST(request);
}
