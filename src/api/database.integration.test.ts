import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";

const enabled =
  process.env.RUN_DB_INTEGRATION === "1" && !!process.env.DATABASE_URL;
const suite = enabled ? describe : describe.skip;
const db = new PrismaClient();

suite(
  "PostgreSQL CRUD integration (requires migrated local PostgreSQL)",
  () => {
    let userId: string;
    let companyId: string;
    let executionId: string;

    beforeAll(async () => {
      await db.$connect();
    });

    afterAll(async () => {
      if (userId) await db.user.delete({ where: { id: userId } });
      if (companyId) await db.company.delete({ where: { id: companyId } });
      if (executionId)
        await db.schedulerExecution.delete({ where: { id: executionId } });
      await db.$disconnect();
    });

    it("creates, reads, updates, and deletes profile/job/application records", async () => {
      const user = await db.user.create({
        data: {
          email: `integration-${crypto.randomUUID()}@example.test`,
          profile: {
            create: {
              name: "Synthetic Integration User",
              preferredRoles: ["Engineer"],
            },
          },
          skills: { create: { name: "TypeScript" } },
        },
        include: { profile: true, skills: true },
      });
      userId = user.id;
      expect(user.profile?.name).toBe("Synthetic Integration User");
      expect(user.skills[0].name).toBe("TypeScript");

      const company = await db.company.create({
        data: {
          name: `Synthetic Integration Company ${crypto.randomUUID()}`,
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
          title: "Synthetic Engineer",
          description: "Synthetic data only; not a real vacancy.",
          url: "https://example.test/synthetic-job",
        },
      });
      const application = await db.application.create({
        data: {
          userId,
          jobId: job.id,
          status: "Shortlisted",
          history: { create: { toStatus: "Shortlisted" } },
        },
        include: { history: true },
      });
      expect(application.history[0].toStatus).toBe("Shortlisted");

      const updated = await db.application.update({
        where: { id: application.id },
        data: { notes: "Synthetic integration note", status: "Applied" },
      });
      expect(updated.notes).toBe("Synthetic integration note");
      expect(await db.job.findUnique({ where: { id: job.id } })).not.toBeNull();
      const execution = await db.schedulerExecution.create({
        data: {
          status: "running",
          companiesProcessed: 1,
          details: [{ company: "Synthetic Integration Company" }],
        },
      });
      executionId = execution.id;
      await expect(
        db.schedulerExecution.create({ data: { status: "running" } }),
      ).rejects.toMatchObject({ code: "P2002" });
      const completedExecution = await db.schedulerExecution.update({
        where: { id: execution.id },
        data: {
          status: "succeeded",
          finishedAt: new Date(),
          jobsInserted: 1,
        },
      });
      expect(completedExecution.jobsInserted).toBe(1);
    });
  },
);
