import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { app } from "./server";

const enabled =
  process.env.RUN_DB_INTEGRATION === "1" && !!process.env.DATABASE_URL;
const suite = enabled ? describe : describe.skip;
const db = new PrismaClient();
const apiToken = "integration-api-token";
const originalToken = process.env.API_BEARER_TOKEN;
const originalFetch = globalThis.fetch;
const testAuthEmail = `better-auth-${crypto.randomUUID()}@example.test`;
process.env.RESEND_API_KEY = "integration-mail-key";
process.env.AUTH_EMAIL_FROM = "JobHack <integration@example.test>";
process.env.INITIAL_ADMIN_EMAIL = testAuthEmail;
// Loaded only when the suite runs: the auth module refuses to load without BETTER_AUTH_SECRET.
let auth: (typeof import("../lib/auth"))["auth"];
let authPrisma: (typeof import("../lib/prisma"))["prisma"];
if (enabled) {
  ({ auth } = await import("../lib/auth"));
  ({ prisma: authPrisma } = await import("../lib/prisma"));
}
let deliveredEmails: Array<{ to: string[]; subject: string; html: string }> =
  [];
let adminId = "";
let memberId = "";
let companyId = "";
let applicationId = "";
let resumeId = "";
let documentId = "";

suite("Better Auth and multi-user API isolation", () => {
  beforeAll(async () => {
    process.env.API_BEARER_TOKEN = apiToken;
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url === "https://api.resend.com/emails") {
        deliveredEmails.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ id: "synthetic-email" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return originalFetch(input, init);
    }) as typeof fetch;
    await db.$connect();
    await app.ready();
    const admin = await db.user.create({
      data: {
        email: `admin-${crypto.randomUUID()}@example.test`,
        name: "Synthetic Admin",
        role: "admin",
        emailVerified: true,
        profile: { create: { name: "Synthetic Admin Profile" } },
      },
    });
    const member = await db.user.create({
      data: {
        email: `member-${crypto.randomUUID()}@example.test`,
        name: "Synthetic Member",
        role: "user",
        emailVerified: true,
        profile: { create: { name: "Synthetic Member Profile" } },
      },
    });
    adminId = admin.id;
    memberId = member.id;
    const company = await db.company.create({
      data: {
        name: `Synthetic Isolation Company ${crypto.randomUUID()}`,
        category: "Synthetic test data",
        isProductCompany: true,
        classificationVerified: true,
      },
    });
    companyId = company.id;
    const job = await db.job.create({
      data: {
        companyId,
        source: "synthetic-test",
        sourceId: crypto.randomUUID(),
        title: "Synthetic Isolation Role",
        description: "Synthetic test posting",
        url: "https://example.test/isolation",
      },
    });
    const application = await db.application.create({
      data: { userId: adminId, jobId: job.id, status: "Discovered" },
    });
    applicationId = application.id;
    const resume = await db.resume.create({
      data: {
        userId: adminId,
        filename: "synthetic-resume.pdf",
        mimeType: "application/pdf",
        storagePath: "synthetic-test-only",
        extractedText: "Synthetic resume text",
      },
    });
    resumeId = resume.id;
    const document = await db.applicationDocument.create({
      data: {
        applicationId,
        filename: "synthetic-attachment.pdf",
        mimeType: "application/pdf",
        storagePath: "synthetic-test-only",
      },
    });
    documentId = document.id;
  });

  afterAll(async () => {
    globalThis.fetch = originalFetch;
    if (companyId) await db.company.delete({ where: { id: companyId } });
    await db.user.deleteMany({ where: { id: { in: [adminId, memberId] } } });
    await db.user.deleteMany({ where: { email: testAuthEmail } });
    await app.close();
    await db.$disconnect();
    await authPrisma.$disconnect();
    if (originalToken === undefined) delete process.env.API_BEARER_TOKEN;
    else process.env.API_BEARER_TOKEN = originalToken;
    delete process.env.INITIAL_ADMIN_EMAIL;
  });

  function headers(userId: string) {
    return {
      authorization: `Bearer ${apiToken}`,
      "x-authenticated-user-id": userId,
    };
  }

  async function authRequest(
    path: string,
    method: "GET" | "POST",
    body?: unknown,
    cookie?: string,
  ) {
    return auth.handler(
      new Request(`http://localhost:3000/api/auth${path}`, {
        method,
        headers: {
          ...(body ? { "content-type": "application/json" } : {}),
          ...(cookie ? { cookie } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    );
  }

  function extractEmailUrl(email: { html: string }) {
    const link = email.html.match(/href="([^"]+)"/)?.[1];
    if (!link) throw new Error("Synthetic mail did not contain a link");
    return link.replaceAll("&amp;", "&");
  }

  it("supports verified Better Auth signup, sign-in, reset, and sign-out", async () => {
    const registered = await authRequest("/sign-up/email", "POST", {
      name: "Synthetic First Admin",
      email: testAuthEmail,
      password: "integration-password-123",
      callbackURL: "/login?verification=success",
    });
    expect(registered.status).toBe(200);
    const unverified = await db.user.findUniqueOrThrow({
      where: { email: testAuthEmail },
    });
    expect(unverified.emailVerified).toBe(false);
    expect(unverified.role).toBe("user");
    expect(deliveredEmails.at(-1)?.subject).toContain("Verify");

    const resent = await authRequest("/send-verification-email", "POST", {
      email: testAuthEmail,
      callbackURL: "/login?verification=success",
    });
    expect(resent.status).toBe(200);
    expect(deliveredEmails.at(-1)?.subject).toContain("Verify");

    const verificationResponse = await auth.handler(
      new Request(extractEmailUrl(deliveredEmails.at(-1)!)),
    );
    expect([302, 303]).toContain(verificationResponse.status);
    const verified = await db.user.findUniqueOrThrow({
      where: { email: testAuthEmail },
    });
    expect(verified.emailVerified).toBe(true);
    expect(verified.role).toBe("admin");

    const signedIn = await authRequest("/sign-in/email", "POST", {
      email: testAuthEmail,
      password: "integration-password-123",
    });
    expect(signedIn.status).toBe(200);
    const cookie = signedIn.headers.get("set-cookie")?.split(";")[0];
    expect(cookie).toBeTruthy();
    expect(await db.session.count({ where: { userId: verified.id } })).toBe(1);

    const resetRequested = await authRequest(
      "/request-password-reset",
      "POST",
      {
        email: testAuthEmail,
        redirectTo: "/reset-password",
      },
    );
    expect(resetRequested.status).toBe(200);
    expect(deliveredEmails.at(-1)?.subject).toContain("Reset");
    const resetUrl = new URL(extractEmailUrl(deliveredEmails.at(-1)!));
    const resetToken = resetUrl.pathname.split("/").filter(Boolean).at(-1);
    expect(resetToken).toBeTruthy();
    const reset = await authRequest("/reset-password", "POST", {
      token: resetToken,
      newPassword: "another-integration-password-456",
    });
    expect(reset.status).toBe(200);
    expect(await db.session.count({ where: { userId: verified.id } })).toBe(0);

    const oldPassword = await authRequest("/sign-in/email", "POST", {
      email: testAuthEmail,
      password: "integration-password-123",
    });
    expect(oldPassword.status).toBe(401);
    const newPassword = await authRequest("/sign-in/email", "POST", {
      email: testAuthEmail,
      password: "another-integration-password-456",
    });
    expect(newPassword.status).toBe(200);
    const newCookie = newPassword.headers.get("set-cookie")?.split(";")[0];
    const signedOut = await authRequest(
      "/sign-out",
      "POST",
      undefined,
      newCookie,
    );
    expect(signedOut.status).toBe(200);
    expect(await db.session.count({ where: { userId: verified.id } })).toBe(0);
  });

  it("returns each account's own profile and applications only", async () => {
    const adminProfile = await app.inject({
      method: "GET",
      url: "/api/profile",
      headers: headers(adminId),
    });
    const memberProfile = await app.inject({
      method: "GET",
      url: "/api/profile",
      headers: headers(memberId),
    });
    expect(adminProfile.json().profile.name).toBe("Synthetic Admin Profile");
    expect(memberProfile.json().profile.name).toBe("Synthetic Member Profile");
    const adminApplications = await app.inject({
      method: "GET",
      url: "/api/applications",
      headers: headers(adminId),
    });
    const memberApplications = await app.inject({
      method: "GET",
      url: "/api/applications",
      headers: headers(memberId),
    });
    expect(
      adminApplications.json().map((row: { id: string }) => row.id),
    ).toContain(applicationId);
    expect(memberApplications.json()).toEqual([]);
    const foreignApplication = await app.inject({
      method: "GET",
      url: `/api/applications/${applicationId}`,
      headers: headers(memberId),
    });
    expect(foreignApplication.statusCode).toBe(404);
  });

  it("requires the internal bearer and protects shared administration", async () => {
    const unauthorized = await app.inject({
      method: "GET",
      url: "/api/applications",
      headers: { "x-authenticated-user-id": adminId },
    });
    expect(unauthorized.statusCode).toBe(401);
    const memberAdminAction = await app.inject({
      method: "POST",
      url: "/api/companies",
      headers: {
        ...headers(memberId),
        "x-authenticated-user-role": "admin",
        "content-type": "application/json",
      },
      payload: {},
    });
    expect(memberAdminAction.statusCode).toBe(403);
  });

  it("keeps resumes, attachments, and notification settings private", async () => {
    const adminResumes = await app.inject({
      method: "GET",
      url: "/api/resumes",
      headers: headers(adminId),
    });
    const memberResumes = await app.inject({
      method: "GET",
      url: "/api/resumes",
      headers: headers(memberId),
    });
    expect(adminResumes.json().map((row: { id: string }) => row.id)).toContain(
      resumeId,
    );
    expect(memberResumes.json()).toEqual([]);
    const foreignResume = await app.inject({
      method: "GET",
      url: `/api/resumes/${resumeId}/file`,
      headers: headers(memberId),
    });
    expect(foreignResume.statusCode).toBe(404);
    const foreignAttachment = await app.inject({
      method: "GET",
      url: `/api/application-documents/${documentId}/download`,
      headers: headers(memberId),
    });
    expect(foreignAttachment.statusCode).toBe(404);

    const memberSettings = await app.inject({
      method: "PUT",
      url: "/api/notifications",
      headers: { ...headers(memberId), "content-type": "application/json" },
      payload: {
        enabled: true,
        minimumScore: 85,
        frequency: "daily",
        dailyDigest: true,
      },
    });
    expect(memberSettings.statusCode).toBe(200);
    expect(memberSettings.json().userId).toBe(memberId);
  });
});
