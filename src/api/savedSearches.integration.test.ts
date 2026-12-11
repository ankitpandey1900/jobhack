import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { alertSavedSearches } from "./services/savedSearchAlerts";

const enabled =
  process.env.RUN_DB_INTEGRATION === "1" && !!process.env.DATABASE_URL;
const suite = enabled ? describe : describe.skip;
const db = new PrismaClient();
const token = crypto.randomUUID().slice(0, 8);
let userId = "";
let jobId = "";
let otherJobId = "";

suite("Saved search alerts", () => {
  beforeAll(async () => {
    process.env.TELEGRAM_BOT_TOKEN = "test-bot";
    const user = await db.user.create({
      data: {
        email: `alerts-${token}@example.test`,
        name: "Alert Tester",
        emailVerified: true,
        preferences: { create: { enabled: true, telegramChatId: "12345" } },
        savedSearches: {
          create: { name: "Rare title", filters: { q: `zz${token}` } },
        },
      },
    });
    userId = user.id;
    // Any live company will do: the search finds the job by its unique title.
    const company = await db.company.findFirstOrThrow({
      where: {
        active: true,
        isProductCompany: true,
        classificationVerified: true,
        verificationStatus: "Verified",
        source: { is: { active: true } },
      },
    });
    const job = (title: string) =>
      db.job.create({
        data: {
          companyId: company.id,
          source: "test",
          sourceId: crypto.randomUUID(),
          title,
          description: "",
          url: "https://example.test/job",
        },
      });
    jobId = (await job(`Engineer zz${token}`)).id;
    otherJobId = (await job("Unrelated gardener")).id;
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await db.job.deleteMany({ where: { id: { in: [jobId, otherJobId] } } });
    await db.user.delete({ where: { id: userId } }).catch(() => {});
    await db.$disconnect();
  });

  it("sends one message with only the matching new job, and never twice", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    expect(await alertSavedSearches(userId, [jobId, otherJobId])).toBe(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body.chat_id).toBe("12345");
    expect(body.text).toContain(`Engineer zz${token}`);
    expect(body.text).not.toContain("gardener");
    expect(await alertSavedSearches(userId, [jobId])).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends nothing for jobs that were not new in this sync", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    expect(await alertSavedSearches(userId, [otherJobId])).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
