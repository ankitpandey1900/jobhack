import Fastify from "fastify";
import { AsyncLocalStorage } from "node:async_hooks";
import { PrismaClient } from "@prisma/client";
import { withDbRetry } from "../lib/dbRetry";
import { GreenhouseConnector } from "../connectors/greenhouse";
import { LeverConnector } from "../connectors/lever";
import { AshbyConnector } from "../connectors/ashby";
import { SmartRecruitersConnector } from "../connectors/smartrecruiters";
import { JoobleConnector, joobleGap } from "../connectors/jooble";
import { WorkdayConnector } from "../connectors/workday";
import { AmazonConnector } from "../connectors/amazon";

export const app = Fastify({
  logger: {
    redact: ["req.headers.authorization", "req.headers.cookie"],
  },
  bodyLimit: 1024 * 1024,
});
export const db = withDbRetry(
  new PrismaClient({
    transactionOptions: { maxWait: 10_000, timeout: 30_000 },
  }),
);
// Jooble's daily request limit is shared by every deploy, so its last-fetch times live in the database.
const gapKey = (k: string) => `jooble:${k}`;
joobleGap.store = {
  get: async (k) =>
    Number(
      (
        (await db.systemSetting.findUnique({ where: { key: gapKey(k) } }))
          ?.value as { at?: number } | undefined
      )?.at ?? 0,
    ),
  set: async (k, at) => {
    await db.systemSetting.upsert({
      where: { key: gapKey(k) },
      create: { key: gapKey(k), value: { at } },
      update: { value: { at } },
    });
  },
  clear: async (k) => {
    await db.systemSetting.deleteMany({ where: { key: gapKey(k) } });
  },
};
export type AuthContext = { userId: string; role: string } | null;
export const authContext = new AsyncLocalStorage<AuthContext>();
export const currentUserId = () => authContext.getStore()?.userId;
export const currentUserRole = () => authContext.getStore()?.role;
export function requireAdmin(reply: any) {
  if (currentUserRole() === "admin") return true;
  reply.code(403).send({ error: "Administrator access is required." });
  return false;
}
export function safeErrorMessage(error: unknown): string {
  let message = error instanceof Error ? error.message : String(error);
  for (const value of [
    process.env.DATABASE_URL,
    process.env.DIRECT_URL,
    process.env.API_BEARER_TOKEN,
    process.env.JOB_HUNTER_API_TOKEN,
    process.env.TELEGRAM_BOT_TOKEN,
    process.env.SESSION_SECRET,
    process.env.BETTER_AUTH_SECRET,
    process.env.GROQ_API_KEY,
  ]) {
    if (value && value.length >= 4)
      message = message.split(value).join("[REDACTED]");
  }
  return message
    .replace(/(postgres(?:ql)?:\/\/)[^\s/@]+:[^\s/@]+@/gi, "$1[REDACTED]@")
    .replace(/(Bearer\s+)[^\s,;]+/gi, "$1[REDACTED]");
}
export const connectors = {
  greenhouse: new GreenhouseConnector(),
  lever: new LeverConnector(),
  ashby: new AshbyConnector(),
  smartrecruiters: new SmartRecruitersConnector(),
  jooble: new JoobleConnector(),
  workday: new WorkdayConnector(),
  amazon: new AmazonConnector(),
};
