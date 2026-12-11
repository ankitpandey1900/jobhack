import { z } from "zod";
import { randomUUID } from "node:crypto";
import { app, currentUserId, db } from "../context";
import { telegramCall } from "../services/notifyService";

// Notification settings and the Telegram link.
export function registerNotificationRoutes() {
  app.get("/api/notifications", async (_req, reply) => {
    const userId = currentUserId();
    if (!userId)
      return reply.code(503).send({ error: "Personal user is not configured" });
    const pref = await db.notificationPreference.findUnique({
      where: { userId },
    });
    return {
      enabled: pref?.enabled ?? false,
      telegramConnected: Boolean(pref?.telegramChatId),
      minimumScore: pref?.minimumScore ?? 85,
      frequency: pref?.frequency ?? "daily",
      dailyDigest: pref?.dailyDigest ?? true,
    };
  });
  // The chat ID is only ever set by the verified /start handshake below, so nobody can
  // point the shared bot at someone else's chat.
  app.post("/api/notifications/telegram/link", async (_req, reply) => {
    const userId = currentUserId();
    if (!userId)
      return reply.code(503).send({ error: "Personal user is not configured" });
    if (!process.env.TELEGRAM_BOT_TOKEN)
      return reply.code(503).send({ error: "Telegram bot is not configured." });
    const me = await telegramCall("getMe")
      .then((r) => r.json())
      .catch(() => null);
    const username = me?.result?.username;
    if (!username)
      return reply.code(502).send({ error: "Telegram bot is unreachable." });
    const token = randomUUID().replace(/-/g, "");
    const identifier = `telegram-link:${userId}`;
    await db.$transaction([
      db.verification.deleteMany({ where: { identifier } }),
      db.verification.create({
        data: {
          identifier,
          value: token,
          expiresAt: new Date(Date.now() + 15 * 60_000),
        },
      }),
    ]);
    return { url: `https://t.me/${username}?start=${token}` };
  });
  app.post("/api/notifications/telegram/check", async (_req, reply) => {
    const userId = currentUserId();
    if (!userId)
      return reply.code(503).send({ error: "Personal user is not configured" });
    const link = await db.verification.findFirst({
      where: {
        identifier: `telegram-link:${userId}`,
        expiresAt: { gt: new Date() },
      },
    });
    if (!link) return { connected: false };
    // shortcut: getUpdates sees at most the last 100 pending bot messages, switch to a webhook when many users link at once.
    const updates = await telegramCall("getUpdates", { limit: 100, timeout: 0 })
      .then((r) => r.json())
      .catch(() => null);
    if (!updates?.ok)
      return reply
        .code(502)
        .send({ error: "Could not read Telegram updates." });
    const hit = (updates.result as any[]).find(
      (u) => u.message?.text === `/start ${link.value}`,
    );
    if (!hit) return { connected: false };
    await db.$transaction([
      db.notificationPreference.upsert({
        where: { userId },
        create: {
          userId,
          enabled: true,
          telegramChatId: String(hit.message.chat.id),
        },
        update: { enabled: true, telegramChatId: String(hit.message.chat.id) },
      }),
      db.verification.deleteMany({ where: { identifier: link.identifier } }),
    ]);
    await telegramCall("sendMessage", {
      chat_id: hit.message.chat.id,
      text: "Connected. You will get matching jobs here.",
    }).catch(() => undefined);
    return { connected: true };
  });
  app.put("/api/notifications", async (req, reply) => {
    const userId = currentUserId();
    if (!userId)
      return reply.code(503).send({ error: "Personal user is not configured" });
    const data = z
      .object({
        enabled: z.boolean(),
        minimumScore: z.number().int().min(0).max(100),
        frequency: z.enum(["instant", "daily", "weekly"]),
        dailyDigest: z.boolean(),
      })
      .parse(req.body);
    const saved = await db.notificationPreference.upsert({
      where: { userId },
      create: { ...data, userId },
      update: data,
    });
    return saved;
  });
  app.post("/api/notifications/test", async (req: any, reply) => {
    const userId = currentUserId();
    if (!userId)
      return reply.code(401).send({ error: "Authentication required." });
    const preferences = await db.notificationPreference.findUnique({
      where: { userId },
    });
    const chatId = preferences?.telegramChatId;
    if (!chatId)
      return reply.code(409).send({ error: "Connect Telegram first." });
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token)
      return reply.code(503).send({ error: "Telegram bot is not configured." });
    const response = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: "JobHack test notification",
        }),
      },
    );
    if (!response.ok)
      return reply.code(502).send({ error: "Telegram rejected notification" });
    return { sent: true };
  });
}
