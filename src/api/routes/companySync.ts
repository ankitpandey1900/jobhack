import { isTechTitle } from "../../domain/techRoles";
import { dedupeJobs, retryOperation } from "../../connectors/types";
import { extractRequiredSkills } from "../../domain/matching";
import {
  app,
  connectors,
  currentUserId,
  db,
  requireAdmin,
  safeErrorMessage,
} from "../context";

const activeCompanySyncs = new Set<string>();

// Sync one company's board into jobs.
export function registerCompanySyncRoutes() {
  app.post("/api/companies/:id/sync", async (req: any, reply) => {
    if (currentUserId() && !requireAdmin(reply)) return;
    const company = await db.company.findUnique({
      where: { id: req.params.id },
      include: { source: true },
    });
    if (!company || !company.source)
      return reply.code(404).send({ error: "Company or source not found" });
    const source = company.source;
    if (!source.active)
      return reply.code(409).send({ error: "Source is inactive" });
    if (
      !company.active ||
      !company.isProductCompany ||
      !company.classificationVerified ||
      company.verificationStatus !== "Verified" ||
      !company.verifiedAt
    )
      return reply
        .code(409)
        .send({ error: "Company is not verified and eligible for discovery" });
    if (!source.boardId?.trim())
      return reply
        .code(409)
        .send({ error: "Official ATS board identifier is not configured" });
    if (activeCompanySyncs.has(company.id))
      return reply
        .code(409)
        .send({ error: "A sync for this company is already running." });
    activeCompanySyncs.add(company.id);
    try {
      const provider = source.provider as keyof typeof connectors;
      await db.ingestionRun.updateMany({
        where: {
          companyId: company.id,
          status: "running",
          startedAt: { lt: new Date(Date.now() - 30 * 60 * 1000) },
        },
        data: {
          status: "failed",
          finishedAt: new Date(),
          error:
            "Marked failed after exceeding the 30 minute ingestion lock timeout.",
        },
      });
      let run;
      try {
        run = await db.ingestionRun.create({
          data: { companyId: company.id, provider, status: "running" },
        });
      } catch (error) {
        if ((error as { code?: string }).code === "P2002")
          return reply
            .code(409)
            .send({ error: "A sync for this company is already running." });
        throw error;
      }
      const startedAt = Date.now();
      let invalidJobs = 0;
      try {
        const raw = await retryOperation(() =>
          connectors[provider].fetch(
            {
              id: company.id,
              name: company.name,
              source: provider,
              boardId: source.boardId ?? "",
              active: company.active,
              isProductCompany: company.isProductCompany,
              classificationVerified: company.classificationVerified,
            },
            AbortSignal.timeout(20000),
            () => {
              invalidJobs += 1;
            },
          ),
        );
        const everyJob = dedupeJobs(raw);
        const deduped = everyJob.filter((job) => isTechTitle(job.title));
        const sourceIds = deduped.map((job) => job.sourceId);
        const existingJobs = sourceIds.length
          ? await db.job.findMany({
              where: { source: provider, sourceId: { in: sourceIds } },
              select: {
                id: true,
                sourceId: true,
                title: true,
                description: true,
                url: true,
                locations: true,
                workMode: true,
                employmentType: true,
                minExperience: true,
                maxExperience: true,
                postedAt: true,
                isOpen: true,
              },
            })
          : [];
        const existingBySourceId = new Map(
          existingJobs.map((job) => [job.sourceId, job]),
        );
        const newJobs = deduped.filter(
          (job) => !existingBySourceId.has(job.sourceId),
        );
        const createdJobs = newJobs.length
          ? await db.job.createManyAndReturn({
              data: newJobs.map((job) => {
                const { postingUrl: _postingUrl, ...persistedJob } = job;
                return {
                  companyId: company.id,
                  ...persistedJob,
                  postedAt: job.postedAt,
                };
              }),
              skipDuplicates: true,
              select: { id: true, sourceId: true },
            })
          : [];
        let inserted = createdJobs.length;
        let updated = 0;
        const insertedJobIds = createdJobs.map((job) => job.id);
        for (const job of deduped) {
          const existing = existingBySourceId.get(job.sourceId);
          if (!existing) continue;
          const postedAtChanged =
            (existing.postedAt?.getTime() ?? null) !==
            (job.postedAt?.getTime() ?? null);
          const changed =
            existing.title !== job.title ||
            existing.description !== job.description ||
            existing.url !== job.url ||
            JSON.stringify(existing.locations) !==
              JSON.stringify(job.locations) ||
            existing.workMode !== job.workMode ||
            existing.employmentType !== job.employmentType ||
            existing.minExperience !== (job.minExperience ?? null) ||
            existing.maxExperience !== (job.maxExperience ?? null) ||
            postedAtChanged ||
            !existing.isOpen;
          if (!changed) continue;
          await db.job.update({
            where: { id: existing.id },
            data: {
              title: job.title,
              description: job.description,
              url: job.url,
              locations: job.locations,
              workMode: job.workMode,
              employmentType: job.employmentType,
              minExperience: job.minExperience,
              maxExperience: job.maxExperience,
              postedAt: job.postedAt,
              isOpen: true,
            },
          });
          updated += 1;
        }
        // Extract skills once here so matching never has to re-read job descriptions.
        const stored = await db.job.findMany({
          where: { companyId: company.id, source: provider },
          select: { id: true, sourceId: true },
        });
        const idBySourceId = new Map(stored.map((j) => [j.sourceId, j.id]));
        const skillRows = deduped.flatMap((job) => {
          const jobId = idBySourceId.get(job.sourceId);
          return jobId
            ? extractRequiredSkills(job.title, job.description).map((name) => ({
                jobId,
                name,
              }))
            : [];
        });
        await db.$transaction([
          db.jobSkill.deleteMany({
            where: { jobId: { in: [...idBySourceId.values()] } },
          }),
          db.jobSkill.createMany({ data: skillRows, skipDuplicates: true }),
        ]);
        // An empty board is more likely an outage than every posting closing.
        if (invalidJobs === 0 && everyJob.length > 0) {
          const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
          await db.job.updateMany({
            where: {
              companyId: company.id,
              source: provider,
              sourceId: { notIn: deduped.map((j) => j.sourceId) },
              // Jooble and Amazon return only the newest listings, so a job missing from them may still be live.
              // Close those only once they are a month old.
              ...(provider === "jooble" || provider === "amazon"
                ? {
                    OR: [
                      { postedAt: { lt: monthAgo } },
                      { postedAt: null, discoveredAt: { lt: monthAgo } },
                    ],
                  }
                : {}),
            },
            data: { isOpen: false },
          });
        }
        await db.jobSource.update({
          where: { id: source.id },
          data: { lastSuccessfulSync: new Date(), lastSyncError: null },
        });
        await db.company.update({
          where: { id: company.id },
          data: { lastSyncedAt: new Date(), lastSyncError: null },
        });
        await db.ingestionRun.update({
          where: { id: run.id },
          data: {
            status: "succeeded",
            jobsFound: deduped.length,
            jobsInserted: inserted,
            jobsUpdated: updated,
            duplicatesIgnored: raw.length - deduped.length,
            invalidJobs,
            durationMs: Date.now() - startedAt,
            finishedAt: new Date(),
          },
        });
        return {
          companiesProcessed: 1,
          successfulConnectors: [provider],
          failedConnectors: [],
          company: company.name,
          jobsDiscovered: deduped.length,
          jobsInserted: inserted,
          insertedJobIds,
          duplicatesIgnored: raw.length - deduped.length,
          invalidJobs,
          jobsUpdated: updated,
          closedJobsDetection:
            invalidJobs === 0 && deduped.length > 0
              ? "applied"
              : "skipped because some postings were invalid or the board was empty",
          durationMs: Date.now() - startedAt,
        };
      } catch (e) {
        const message = safeErrorMessage(e);
        await db.ingestionRun.update({
          where: { id: run.id },
          data: {
            status: "failed",
            error: message,
            invalidJobs,
            durationMs: Date.now() - startedAt,
            finishedAt: new Date(),
          },
        });
        await db.company.update({
          where: { id: company.id },
          data: { lastSyncError: message },
        });
        await db.jobSource.update({
          where: { id: source.id },
          data: { lastSyncError: message },
        });
        return reply
          .code(502)
          .send({ error: "Source sync failed", detail: message });
      }
    } finally {
      activeCompanySyncs.delete(company.id);
    }
  });
}
