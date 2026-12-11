import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { sendFollowUpReminders } from "./services/followUpReminders";

const enabled =
  process.env.RUN_DB_INTEGRATION === "1" && !!process.env.DATABASE_URL;
const suite = enabled ? describe : describe.skip;
const db = new PrismaClient();
const token = crypto.randomUUID().slice(0, 8);
const ago = (days: number) => new Date(Date.now() - days * 86400000);
let userId = "";
const jobIds: string[] = [];

suite("Follow-up reminders", () => {
  beforeAll(async () => {
    process.env.TELEGRAM_BOT_TOKEN = "test-bot";
    userId = (
      await db.user.create({
        data: {
          email: `followup-${token}@example.test`,
          name: "Follow Tester",
          emailVerified: true,
          preferences: { create: { enabled: true, telegramChatId: "999" } },
        },
      })
    ).id;
    const company = await db.company.findFirstOrThrow();
    const make = async (title: string, status: string, days: number) => {
      const job = await db.job.create({
        data: {
          companyId: company.id,
          source: "test",
          sourceId: crypto.randomUUID(),
          title,
          description: "",
          url: "https://example.test/j",
        },
      });
      jobIds.push(job.id);
      await db.application.create({
        data: { userId, jobId: job.id, status, appliedAt: ago(days) },
      });
    };
    await make(`Due ${token}`, "Applied", 8);
    await make(`Too new ${token}`, "Applied", 3);
    await make(`Too old ${token}`, "Applied", 60);
    await make(`Moved on ${token}`, "Interview", 8);
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await db.job.deleteMany({ where: { id: { in: jobIds } } });
    await db.user.delete({ where: { id: userId } }).catch(() => {});
    await db.$disconnect();
  });
  it("reminds once, only for applications at Applied for 7 to 30 days", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    expect(await sendFollowUpReminders(userId)).toBe(1);
    const text = JSON.parse(String(fetchMock.mock.calls[0][1].body)).text;
    expect(text).toContain(`Due ${token}`);
    for (const t of ["Too new", "Too old", "Moved on"])
      expect(text).not.toContain(t);
    expect(await sendFollowUpReminders(userId)).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
