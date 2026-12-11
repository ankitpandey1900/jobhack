import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import { verificationRequired } from "../lib/verification";
import { safeEqual } from "./security";
import { app, authContext, db, safeErrorMessage } from "./context";

// Plugins, the bearer-token and user hook, health checks and the error handler.
export async function configureApp() {
  await app.register(cors, {
    origin: process.env.WEB_ORIGIN ?? "http://localhost:3000",
  });
  // The Next.js proxy is the only caller, so IP alone would share one bucket across all users.
  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute",
    keyGenerator: (request) =>
      String(request.headers["x-authenticated-user-id"] ?? request.ip),
  });
  await app.register(multipart, {
    limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  });
  app.addHook("onRequest", (request, reply, done) => {
    if (request.url === "/health" || request.method === "OPTIONS")
      return done();
    if (request.url.split("?")[0] === "/api/scheduler/run") return done();
    const token = process.env.API_BEARER_TOKEN;
    if (
      !token ||
      !safeEqual(request.headers.authorization ?? "", `Bearer ${token}`)
    ) {
      reply.code(401).send({ error: "Unauthorized" });
      return;
    }
    const rawUserId = request.headers["x-authenticated-user-id"];
    if (!rawUserId) return authContext.run(null, done);
    if (typeof rawUserId !== "string" || !/^[0-9a-f-]{36}$/i.test(rawUserId)) {
      reply.code(401).send({ error: "Unauthorized" });
      return;
    }
    void db.user
      .findUnique({
        where: { id: rawUserId },
        select: { id: true, role: true, emailVerified: true, banned: true },
      })
      .then((user) => {
        if (
          (verificationRequired && !user?.emailVerified) ||
          !user ||
          user.banned
        ) {
          reply.code(401).send({ error: "Unauthorized" });
          return;
        }
        authContext.run({ userId: user.id, role: user.role }, done);
      })
      .catch(done);
  });
  app.addHook("onClose", async () => db.$disconnect());
  const health = async () => ({
    ok: true,
    database: await db.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
  });
  app.get("/health", health);
  // Same check behind the authenticated proxy, for the dashboard status dot.
  app.get("/api/health", health);
  app.setErrorHandler((error, _request, reply) => {
    const e = error as Error & { statusCode?: number; code?: string };
    // A malformed id or a null character in input is the caller's mistake, not a server fault.
    if (
      e.code === "P2023" ||
      /invalid byte sequence|Error creating UUID/i.test(e.message)
    )
      return reply.code(400).send({ error: "Invalid request" });
    const safeMessage = safeErrorMessage(e);
    app.log.error({ error: safeMessage }, "Request failed");
    reply.code(e.statusCode ?? 500).send({
      error: e.statusCode ? safeMessage : "Internal server error",
    });
  });
}
