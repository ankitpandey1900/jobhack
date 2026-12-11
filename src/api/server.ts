import "dotenv/config";
import { isTechTitle } from "../domain/techRoles";
import Fastify from "fastify";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { basename, join, resolve, sep } from "node:path";
import { Prisma, PrismaClient } from "@prisma/client";
import { withDbRetry } from "../lib/dbRetry";
import { verificationRequired } from "../lib/verification";
import { GreenhouseConnector } from "../connectors/greenhouse";
import { LeverConnector } from "../connectors/lever";
import { AshbyConnector } from "../connectors/ashby";
import { SmartRecruitersConnector } from "../connectors/smartrecruiters";
import { WorkdayConnector } from "../connectors/workday";
import { AdzunaConnector } from "../connectors/adzuna";
import {
  checkPublicJobUrl,
  dedupeJobs,
  retryOperation,
} from "../connectors/types";
import { eligibleCompany } from "../domain/companies";
import {
  extractRequiredSkills,
  matchWeights,
  normLoc,
  scoreJob,
} from "../domain/matching";
import {
  applicationRequestSchema,
  applicationStatuses,
} from "../domain/applications";
import {
  notificationDedupeKey,
  selectNewlyMatchedJobs,
} from "../domain/notifications";
import { parseResume } from "./resume";
import { createResumeDraft } from "../domain/resumeTailoring";
import { exportResumeDocx } from "./docxExport";
import { isPublicHttpsUrl, matchesFileType, safeEqual } from "./security";
import {
  generateGroqResumeSuggestions,
  GroqResumeError,
} from "../lib/groq-resume";

export const app = Fastify({
  logger: {
    redact: ["req.headers.authorization", "req.headers.cookie"],
  },
  bodyLimit: 1024 * 1024,
});
const db = withDbRetry(
  new PrismaClient({
    transactionOptions: { maxWait: 10_000, timeout: 30_000 },
  }),
);
type AuthContext = { userId: string; role: string } | null;
const authContext = new AsyncLocalStorage<AuthContext>();
const currentUserId = () => authContext.getStore()?.userId;
const currentUserRole = () => authContext.getStore()?.role;
let schedulerRunning = false;
const activeCompanySyncs = new Set<string>();
function requireAdmin(reply: any) {
  if (currentUserRole() === "admin") return true;
  reply.code(403).send({ error: "Administrator access is required." });
  return false;
}
function safeErrorMessage(error: unknown): string {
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
const connectors = {
  greenhouse: new GreenhouseConnector(),
  lever: new LeverConnector(),
  ashby: new AshbyConnector(),
  smartrecruiters: new SmartRecruitersConnector(),
  workday: new WorkdayConnector(),
  adzuna: new AdzunaConnector(),
};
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
  if (request.url === "/health" || request.method === "OPTIONS") return done();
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
app.get("/api/profile", async () => {
  const userId = currentUserId();
  if (!userId) return { profile: null, skills: [] };
  return {
    profile: await db.userProfile.findUnique({ where: { userId } }),
    skills: await db.userSkill.findMany({ where: { userId } }),
  };
});
app.get("/api/settings/matching", async () =>
  db.systemSetting.findUnique({ where: { key: "matching" } }).then(
    (s) =>
      s?.value ?? {
        threshold: 70,
        weights: {
          skills: 0.4,
          title: 0.25,
          experience: 0.15,
          location: 0.1,
          workMode: 0.1,
        },
      },
  ),
);
app.put("/api/settings/matching", async (req, reply) => {
  if (!requireAdmin(reply)) return;
  const schema = z.object({
    threshold: z.number().min(0).max(100),
    weights: z.object({
      skills: z.number().min(0).max(1),
      title: z.number().min(0).max(1),
      experience: z.number().min(0).max(1),
      location: z.number().min(0).max(1),
      workMode: z.number().min(0).max(1),
    }),
  });
  const data = schema.parse(req.body);
  if (Object.values(data.weights).reduce((a, b) => a + b, 0) <= 0)
    throw new Error("At least one matching weight must be positive");
  return db.systemSetting.upsert({
    where: { key: "matching" },
    create: { key: "matching", value: data },
    update: { value: data },
  });
});
app.put("/api/profile", async (req, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Account identity is required." });
  const uid = userId;
  const schema = z.object({
    name: z.string().max(120).optional(),
    headline: z.string().max(180).optional(),
    preferredRoles: z.array(z.string().max(80)).optional(),
    preferredLocations: z.array(z.string().max(80)).optional(),
    workModes: z.array(z.enum(["Remote", "Hybrid", "On-site"])).optional(),
    minExperience: z.number().int().nonnegative().optional(),
    maxExperience: z.number().int().nonnegative().optional(),
    skills: z.array(z.string().max(80)).optional(),
  });
  const data = schema.parse(req.body);
  const { skills, ...profile } = data;
  const result = await db.userProfile.upsert({
    where: { userId: uid },
    create: { userId: uid, ...profile },
    update: profile,
  });
  if (skills) {
    await db.userSkill.deleteMany({ where: { userId: uid } });
    await db.userSkill.createMany({
      data: skills.map((name) => ({ name, userId: uid })),
      skipDuplicates: true,
    });
  }
  return { profile: result };
});
app.get("/api/companies", async (req: any) => {
  const review = req.query.review === "true";
  return db.company.findMany({
    where: review ? { classificationVerified: false } : {},
    include: { source: true },
    orderBy: [{ priority: "desc" }, { name: "asc" }],
  });
});
app.get("/api/connectors/health", async (_req, reply) => {
  if (!requireAdmin(reply)) return;
  const companies = await db.company.findMany({
    include: {
      source: true,
      ingestionRuns: { orderBy: { startedAt: "desc" }, take: 1 },
    },
    orderBy: [{ priority: "desc" }, { name: "asc" }],
  });
  return {
    connectors: companies.map((company) => ({
      companyId: company.id,
      company: company.name,
      verificationStatus: company.verificationStatus,
      atsProvider: company.atsProvider,
      verificationEvidenceUrl: company.verificationEvidenceUrl,
      verificationCheckedAt: company.verificationCheckedAt,
      verifiedAt: company.verifiedAt,
      verifiedJobCount: company.verifiedJobCount,
      provider: company.source?.provider ?? null,
      boardConfigured: Boolean(company.source?.boardId?.trim()),
      eligible:
        company.active &&
        company.isProductCompany &&
        company.classificationVerified &&
        company.verificationStatus === "Verified" &&
        Boolean(company.verifiedAt),
      sourceActive: company.source?.active ?? false,
      lastSuccessfulSync: company.source?.lastSuccessfulSync ?? null,
      lastError: company.source?.lastSyncError ?? company.lastSyncError,
      latestRun: company.ingestionRuns[0] ?? null,
    })),
  };
});
app.post("/api/companies", async (req, reply) => {
  if (!requireAdmin(reply)) return;
  const data = z
    .object({
      name: z.string().min(2).max(100),
      website: z.string().url().optional(),
      careersUrl: z.string().url().optional(),
      category: z.string().min(2),
      classificationVerified: z.boolean().default(false),
      isProductCompany: z.boolean().default(false),
      companyOrigin: z
        .enum(["India-origin", "Global", "Unknown"])
        .default("Unknown"),
      businessModel: z
        .enum([
          "Product",
          "Product-led platform",
          "Hardware/product engineering",
          "Unverified",
        ])
        .default("Unverified"),
      priorityLevel: z.enum(["High", "Medium", "Low"]).default("Low"),
      priority: z.number().int().min(0).max(100).default(0),
      provider: z
        .enum(["greenhouse", "lever", "ashby", "smartrecruiters", "workday", "adzuna"])
        .optional(),
      atsProvider: z.string().max(100).optional(),
      boardId: z.string().max(160).optional(),
    })
    .parse(req.body);
  const { provider, boardId, ...company } = data;
  const created = await db.company.create({
    data: {
      ...company,
      active: false,
      source: provider
        ? { create: { provider, boardId, active: false } }
        : undefined,
    },
  });
  return reply.code(201).send(created);
});
app.patch("/api/companies/:id", async (req: any, reply) => {
  if (!requireAdmin(reply)) return;
  const data = z
    .object({
      name: z.string().min(2).max(100).optional(),
      website: z.string().url().optional(),
      careersUrl: z.string().url().optional(),
      active: z.boolean().optional(),
      classificationVerified: z.boolean().optional(),
      isProductCompany: z.boolean().optional(),
      companyOrigin: z.enum(["India-origin", "Global", "Unknown"]).optional(),
      businessModel: z
        .enum([
          "Product",
          "Product-led platform",
          "Hardware/product engineering",
          "Unverified",
        ])
        .optional(),
      priorityLevel: z.enum(["High", "Medium", "Low"]).optional(),
      category: z.string().optional(),
      headquarters: z.string().max(120).optional(),
      indiaLocations: z.array(z.string().max(100)).optional(),
      priority: z.number().int().optional(),
      provider: z
        .enum(["greenhouse", "lever", "ashby", "smartrecruiters", "workday", "adzuna"])
        .optional(),
      boardId: z.string().max(160).optional(),
      atsProvider: z.string().max(100).nullable().optional(),
      verificationEvidenceUrl: z.string().url().nullable().optional(),
      verificationNotes: z.string().max(5000).nullable().optional(),
      verificationStatus: z
        .enum(["Unverified", "Pending", "Failed", "Disabled"])
        .optional(),
    })
    .parse(req.body);
  if (data.active === true)
    return reply.code(409).send({
      error: "Use the guarded activation action after ATS verification.",
    });
  const current = await db.company.findUnique({
    where: { id: req.params.id },
    include: { source: true },
  });
  if (!current) return reply.code(404).send({ error: "Company not found" });
  if (data.boardId !== undefined && !data.provider && !current.source)
    return reply.code(400).send({
      error: "Choose the ATS provider before entering a board identifier.",
    });
  const { provider, boardId, ...rest } = data;
  const company: any = { ...rest };
  const boardChanged =
    Boolean(provider && provider !== current.source?.provider) ||
    (boardId !== undefined && boardId !== (current.source?.boardId ?? ""));
  if (boardChanged) {
    company.verificationStatus = "Pending";
    company.verifiedAt = null;
    company.verifiedJobCount = null;
    company.active = false;
  }
  if (company.verificationStatus) {
    company.active = false;
    if (current.source?.active)
      await db.jobSource.update({
        where: { companyId: current.id },
        data: { active: false },
      });
  }
  return db.company.update({
    where: { id: req.params.id },
    data: {
      ...company,
      ...(provider || boardId !== undefined
        ? {
            source: {
              upsert: {
                create: {
                  provider: provider ?? "greenhouse",
                  boardId,
                  active: false,
                },
                update: {
                  ...(provider ? { provider } : {}),
                  ...(boardId !== undefined ? { boardId } : {}),
                  ...(boardChanged ? { active: false } : {}),
                },
              },
            },
          }
        : {}),
    },
  });
});
app.patch("/api/companies/bulk", async (req: any, reply) => {
  if (!requireAdmin(reply)) return;
  const data = z
    .object({
      ids: z.array(z.string().uuid()).min(1).max(200),
      priorityLevel: z.enum(["High", "Medium", "Low"]).optional(),
      verificationStatus: z
        .enum(["Unverified", "Pending", "Failed", "Disabled"])
        .optional(),
      deactivate: z.literal(true).optional(),
    })
    .refine(
      (value) =>
        value.priorityLevel || value.verificationStatus || value.deactivate,
      "Choose a bulk action.",
    )
    .parse(req.body);
  if (data.verificationStatus || data.deactivate) {
    await db.jobSource.updateMany({
      where: { companyId: { in: data.ids } },
      data: { active: false },
    });
  }
  const result = await db.company.updateMany({
    where: { id: { in: data.ids } },
    data: {
      ...(data.priorityLevel ? { priorityLevel: data.priorityLevel } : {}),
      ...(data.verificationStatus
        ? {
            verificationStatus: data.verificationStatus,
            verifiedAt: null,
            verifiedJobCount: null,
            active: false,
          }
        : {}),
      ...(data.deactivate ? { active: false } : {}),
    },
  });
  return { updated: result.count };
});
app.post("/api/companies/:id/verify-source", async (req: any, reply) => {
  if (!requireAdmin(reply)) return;
  const data = z
    .object({
      provider: z.enum(["greenhouse", "lever", "ashby", "smartrecruiters", "workday", "adzuna"]),
      boardId: z.string().min(1).max(160),
      evidenceUrl: z.string().url(),
      officialPageConfirmed: z.literal(true),
    })
    .parse(req.body);
  const company = await db.company.findUnique({
    where: { id: req.params.id },
    include: { source: true },
  });
  if (!company) return reply.code(404).send({ error: "Company not found" });
  const careersHost = company.careersUrl
    ? new URL(company.careersUrl).host
    : "";
  if (!careersHost || new URL(data.evidenceUrl).host !== careersHost)
    return reply.code(400).send({
      error: "Evidence URL must use the configured official careers host.",
    });

  if (!isPublicHttpsUrl(data.evidenceUrl))
    return reply
      .code(400)
      .send({ error: "Evidence URL must be a public https address." });
  const startedAt = Date.now();
  let invalidJobs = 0;
  try {
    const jobs = await retryOperation(() =>
      connectors[data.provider].fetch(
        {
          id: company.id,
          name: company.name,
          source: data.provider,
          boardId: data.boardId,
          active: false,
          isProductCompany: company.isProductCompany,
          classificationVerified: company.classificationVerified,
        },
        AbortSignal.timeout(20000),
        () => {
          invalidJobs += 1;
        },
      ),
    );
    const verifiedJobs = dedupeJobs(jobs);
    if (!verifiedJobs.length)
      throw new Error("Public board returned no valid postings.");
    const sampleJobUrl = verifiedJobs[0].postingUrl ?? verifiedJobs[0].url;
    if (!isPublicHttpsUrl(sampleJobUrl))
      throw new Error("Sample job URL is not a public https address.");
    const sampleLink = await checkPublicJobUrl(
      sampleJobUrl,
      AbortSignal.timeout(10000),
    );
    if (!sampleLink.ok)
      throw new Error(
        `Sample job URL check returned HTTP ${sampleLink.status}.`,
      );
    const checkedAt = new Date();
    await db.$transaction([
      db.jobSource.upsert({
        where: { companyId: company.id },
        create: {
          companyId: company.id,
          provider: data.provider,
          boardId: data.boardId,
          active: false,
        },
        update: {
          provider: data.provider,
          boardId: data.boardId,
          active: false,
          lastSyncError: null,
        },
      }),
      db.company.update({
        where: { id: company.id },
        data: {
          verificationStatus: "Verified",
          atsProvider: data.provider,
          verificationEvidenceUrl: data.evidenceUrl,
          verificationNotes: `Public board returned postings; sample job URL returned HTTP ${sampleLink.status}. ${invalidJobs} invalid posting(s) skipped.`,
          verificationCheckedAt: checkedAt,
          verifiedAt: checkedAt,
          verifiedJobCount: verifiedJobs.length,
          active: false,
          classificationVerified: true,
          isProductCompany: true,
        },
      }),
    ]);
    return {
      company: company.name,
      provider: data.provider,
      boardId: data.boardId,
      status: "Verified",
      jobsFound: verifiedJobs.length,
      invalidJobs,
      sampleJobUrl,
      sampleApplicationUrl: verifiedJobs[0].url,
      sampleUrlStatus: sampleLink.status,
      durationMs: Date.now() - startedAt,
    };
  } catch (error) {
    const message = safeErrorMessage(error);
    const checkedAt = new Date();
    await db.$transaction([
      db.jobSource.upsert({
        where: { companyId: company.id },
        create: {
          companyId: company.id,
          provider: data.provider,
          boardId: data.boardId,
          active: false,
          lastSyncError: message,
        },
        update: {
          provider: data.provider,
          boardId: data.boardId,
          active: false,
          lastSyncError: message,
        },
      }),
      db.company.update({
        where: { id: company.id },
        data: {
          verificationStatus: "Failed",
          atsProvider: data.provider,
          verificationEvidenceUrl: data.evidenceUrl,
          verificationNotes: message,
          verificationCheckedAt: checkedAt,
          verifiedAt: null,
          verifiedJobCount: null,
          active: false,
        },
      }),
    ]);
    return reply.code(502).send({
      company: company.name,
      status: "Failed",
      error: message,
      invalidJobs,
      durationMs: Date.now() - startedAt,
    });
  }
});
app.post("/api/companies/:id/activation", async (req: any, reply) => {
  if (!requireAdmin(reply)) return;
  const { active } = z.object({ active: z.boolean() }).parse(req.body);
  const company = await db.company.findUnique({
    where: { id: req.params.id },
    include: { source: true },
  });
  if (!company) return reply.code(404).send({ error: "Company not found" });
  if (!company.source)
    return reply.code(409).send({ error: "No job source is configured." });
  if (
    active &&
    (company.verificationStatus !== "Verified" ||
      !company.verifiedAt ||
      !company.source.boardId ||
      !company.classificationVerified ||
      !company.isProductCompany)
  )
    return reply.code(409).send({
      error: "Only companies with a live verified board can be activated.",
    });
  const [, source] = await db.$transaction([
    db.company.update({ where: { id: company.id }, data: { active } }),
    db.jobSource.update({ where: { companyId: company.id }, data: { active } }),
  ]);
  return { companyId: company.id, active, sourceActive: source.active };
});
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
        await db.job.updateMany({
          where: {
            companyId: company.id,
            source: provider,
            sourceId: { notIn: deduped.map((j) => j.sourceId) },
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
const cityGroups = [
  ["bangalore", "bengaluru"],
  ["gurgaon", "gurugram"],
  ["mumbai", "bombay"],
  ["chennai", "madras"],
  ["kolkata", "calcutta"],
  ["pune", "poona"],
  ["delhi"],
];
const indiaWords = [
  "india",
  ...cityGroups.flat(),
  "hyderabad",
  "noida",
  "ahmedabad",
  "kochi",
  "jaipur",
  "indore",
  "chandigarh",
  "coimbatore",
  "thiruvananthapuram",
];
// Matches the location filter in the database so it covers every job, not just the newest few hundred.
async function jobIdsInPlaces(patterns: string[]) {
  const rows = await db.$queryRaw<{ id: string }[]>(
    Prisma.sql`SELECT id FROM "Job" WHERE "isOpen" = true AND EXISTS (SELECT 1 FROM unnest(locations) AS place WHERE place ILIKE ANY(${patterns}))`,
  );
  return rows.map((row) => row.id);
}
const indiaPlace =
  /india|bengaluru|bangalore|hyderabad|pune|mumbai|delhi|gurgaon|gurugram|noida|chennai|kolkata|ahmedabad|kochi|jaipur|indore|chandigarh|coimbatore|thiruvananthapuram/i;
app.get("/api/jobs", async (req: any) => {
  const userId = currentUserId();
  const query = z
    .object({
      q: z.string().max(120).optional(),
      matched: z
        .enum(["true", "false"])
        .transform((v) => v === "true")
        .optional(),
      minScore: z.coerce.number().min(0).max(100).optional(),
      location: z.string().max(80).optional(),
      company: z.string().max(120).optional(),
      workMode: z.enum(["Remote", "Hybrid", "On-site"]).optional(),
      india: z
        .enum(["true", "false"])
        .transform((v) => v === "true")
        .optional(),
      sort: z.enum(["match", "newest"]).optional(),
    })
    .parse(req.query);
  const matchConfig = query.matched
    ? await db.systemSetting.findUnique({ where: { key: "matching" } })
    : null;
  const threshold =
    query.minScore ?? Number((matchConfig?.value as any)?.threshold ?? 70);
  const idSets: string[][] = [];
  if (query.india)
    idSets.push(await jobIdsInPlaces(indiaWords.map((w) => `%${w}%`)));
  if (query.location?.trim()) {
    const key = normLoc(query.location);
    const group = cityGroups.find((g) => g.includes(key)) ?? [key];
    idSets.push(await jobIdsInPlaces(group.map((w) => `%${w}%`)));
  }
  const idFilter = idSets.length
    ? idSets.reduce((a, b) => {
        const keep = new Set(b);
        return a.filter((id) => keep.has(id));
      })
    : null;
  const eligibleJob = {
    isOpen: true,
    ...(idFilter ? { id: { in: idFilter } } : {}),
    company: {
      active: true,
      isProductCompany: true,
      classificationVerified: true,
      verificationStatus: "Verified",
      source: { is: { active: true } },
      ...(query.company ? { name: query.company } : {}),
    },
    ...(query.q
      ? {
          OR: [
            { title: { contains: query.q, mode: "insensitive" as const } },
            {
              company: {
                name: { contains: query.q, mode: "insensitive" as const },
              },
            },
          ],
        }
      : {}),
  };
  // Only the fields a job card needs: descriptions are large, and company admin fields stay private.
  const jobSelect = {
    id: true,
    title: true,
    locations: true,
    minExperience: true,
    maxExperience: true,
    discoveredAt: true,
    workMode: true,
    employmentType: true,
    postedAt: true,
    url: true,
    source: true,
    company: { select: { name: true, category: true } },
  } as const;
  type Row = { job: any; match: any };
  let rows: Row[] = [];
  let ranked = false;
  // Best matches first, chosen in the database: the newest jobs rarely contain a user's best matches.
  if (query.matched && userId) {
    const scored = await db.jobMatch.findMany({
      where: { userId, score: { gte: threshold }, job: eligibleJob },
      include: { job: { select: jobSelect } },
      orderBy: [{ score: "desc" }, { job: { postedAt: "desc" } }],
      take: 600,
    });
    if (scored.length) {
      ranked = true;
      rows = scored.map((m) => ({ job: m.job, match: m }));
    }
  }
  if (!ranked) {
    const jobs = await db.job.findMany({
      where: eligibleJob,
      select: {
        ...jobSelect,
        ...(userId ? { matches: { where: { userId } } } : {}),
      },
      orderBy: { postedAt: { sort: "desc", nulls: "last" } },
      take: 400,
    });
    rows = jobs.map((j: any) => ({ job: j, match: j.matches?.[0] }));
  }
  const where = query.location ? normLoc(query.location) : "";
  let filtered = rows.filter(
    ({ job }) =>
      (!where ||
        job.locations.some((l: string) => normLoc(l).includes(where))) &&
      (!query.india || job.locations.some((l: string) => indiaPlace.test(l))) &&
      (!query.workMode ||
        String(job.workMode ?? "")
          .toLowerCase()
          .includes(query.workMode.toLowerCase())),
  );
  if (query.sort === "newest")
    filtered = [...filtered].sort(
      (x, y) =>
        (y.job.postedAt ? +new Date(y.job.postedAt) : 0) -
        (x.job.postedAt ? +new Date(x.job.postedAt) : 0),
    );
  const dto = ({ job: j, match: m }: Row) => ({
    id: j.id,
    title: j.title,
    company: j.company,
    locations: j.locations,
    minExperience: j.minExperience,
    maxExperience: j.maxExperience,
    discoveredAt: j.discoveredAt,
    workMode: j.workMode,
    employmentType: j.employmentType,
    postedAt: j.postedAt,
    url: j.url,
    source: j.source,
    matchScore: m?.score ?? null,
    matchingSkills: (m?.explanation as any)?.matchingSkills ?? [],
    missingSkills: (m?.explanation as any)?.missingSkills ?? [],
    breakdown: m ? ((m.breakdown as any) ?? null) : null,
    weights: m ? matchWeights : null,
  });
  return {
    jobs: filtered.slice(0, 100).map(dto),
    total: filtered.length,
    // The database page is capped, so a full page means there may be more than the count shows.
    capped: rows.length >= (ranked ? 600 : 400),
    ranked,
  };
});
app.get("/api/jobs/:id", async (req: any, reply) => {
  const userId = currentUserId();
  const job = await db.job.findFirst({
    where: {
      id: req.params.id,
      company: {
        active: true,
        isProductCompany: true,
        classificationVerified: true,
        verificationStatus: "Verified",
        source: { is: { active: true } },
      },
    },
    include: {
      company: { select: { name: true, category: true } },
      skills: true,
      ...(userId ? { matches: { where: { userId } } } : {}),
    },
  });
  if (!job) return reply.code(404).send({ error: "Job not found" });
  return job;
});
app.post("/api/jobs/:id/prepare", async (req: any, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Personal user is not configured" });
  const body = z.object({ resumeId: z.string().uuid() }).parse(req.body);
  const [job, resume] = await Promise.all([
    db.job.findFirst({
      where: {
        id: req.params.id,
        isOpen: true,
        company: {
          active: true,
          isProductCompany: true,
          classificationVerified: true,
          verificationStatus: "Verified",
          source: { is: { active: true } },
        },
      },
      include: { company: true, skills: true },
    }),
    db.resume.findFirst({
      where: { id: body.resumeId, userId, reviewedAt: { not: null } },
    }),
  ]);
  if (!job)
    return reply.code(404).send({ error: "Eligible open job not found" });
  if (!resume)
    return reply
      .code(409)
      .send({ error: "Choose a resume that you have reviewed." });
  const parsed = (resume.parsedData ?? {}) as { skills?: string[] };
  const draft = createResumeDraft({
    resumeText: resume.extractedText,
    resumeSkills: parsed.skills ?? [],
    jobTitle: job.title,
    jobDescription: job.description,
    jobSkills: job.skills.map((skill) => skill.name),
  });
  const existing = await db.application.findUnique({
    where: { userId_jobId: { userId, jobId: job.id } },
  });
  const application = await db.application.upsert({
    where: { userId_jobId: { userId, jobId: job.id } },
    create: {
      userId,
      jobId: job.id,
      resumeId: resume.id,
      status: "Application prepared",
      history: { create: { toStatus: "Application prepared" } },
    },
    update: {
      resumeId: resume.id,
      ...(existing?.status !== "Application prepared"
        ? {
            status: "Application prepared",
            history: {
              create: {
                fromStatus: existing?.status ?? null,
                toStatus: "Application prepared",
              },
            },
          }
        : {}),
    },
  });
  const savedDraft = await db.tailoredResumeDraft.upsert({
    where: { applicationId: application.id },
    create: {
      applicationId: application.id,
      sourceResumeId: resume.id,
      ...draft,
    },
    update: { sourceResumeId: resume.id, ...draft },
  });
  return reply.code(existing ? 200 : 201).send({
    applicationId: application.id,
    job: { id: job.id, title: job.title, company: job.company.name },
    draft: savedDraft,
  });
});
app.post("/api/jobs/:id/save", async (req: any, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Personal user is not configured" });
  if (
    !(await db.job.findUnique({
      where: { id: req.params.id },
      select: { id: true },
    }))
  )
    return reply.code(404).send({ error: "Job not found" });
  return db.savedJob.upsert({
    where: { userId_jobId: { userId, jobId: req.params.id } },
    create: { userId, jobId: req.params.id },
    update: {},
  });
});
app.get("/api/jobs/saved", async (_req, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Personal user is not configured" });
  const rows = await db.savedJob.findMany({
    where: { userId },
    select: { jobId: true },
  });
  return { jobIds: rows.map((row) => row.jobId) };
});
app.delete("/api/jobs/:id/save", async (req: any, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Personal user is not configured" });
  await db.savedJob.deleteMany({
    where: { userId, jobId: req.params.id },
  });
  return reply.code(204).send();
});
app.post("/api/applications", async (req, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Personal user is not configured" });
  const data = applicationRequestSchema.parse(req.body);
  const current = await db.application.findUnique({
    where: { userId_jobId: { userId, jobId: data.jobId } },
  });
  const result = await db.application.upsert({
    where: { userId_jobId: { userId, jobId: data.jobId } },
    create: {
      ...data,
      userId,
      appliedAt: data.status === "Applied" ? new Date() : undefined,
      history: { create: { toStatus: data.status } },
    },
    update: {
      ...data,
      appliedAt:
        data.status === "Applied"
          ? (current?.appliedAt ?? new Date())
          : current?.appliedAt,
      history: {
        create: { fromStatus: current?.status ?? null, toStatus: data.status },
      },
    },
  });
  return reply.code(current ? 200 : 201).send(result);
});
app.get("/api/stats", async () => {
  const userId = currentUserId();
  const since = new Date(Date.now() - 14 * 86400000);
  const [openJobs, companies, perDay, apps] = await Promise.all([
    db.job.count({ where: { isOpen: true } }),
    db.company.count({ where: { active: true } }),
    db.$queryRaw<{ day: Date; count: bigint }[]>(
      Prisma.sql`SELECT date_trunc('day', "discoveredAt") AS day, count(*) AS count FROM "Job" WHERE "isOpen" = true AND "discoveredAt" >= ${since} GROUP BY 1 ORDER BY 1`,
    ),
    userId
      ? db.application.groupBy({
          by: ["status"],
          where: { userId },
          _count: { _all: true },
        })
      : [],
  ]);
  const scores = userId
    ? await db.jobMatch.findMany({
        where: { userId, score: { gt: 0 } },
        select: {
          score: true,
          job: {
            select: { isOpen: true, company: { select: { name: true } } },
          },
        },
      })
    : [];
  const open = scores.filter((m) => m.job.isOpen);
  const byCompany = new Map<string, number>();
  for (const m of open)
    byCompany.set(
      m.job.company.name,
      (byCompany.get(m.job.company.name) ?? 0) + 1,
    );
  const dayKey = (d: Date) => d.toISOString().slice(0, 10);
  const counts = new Map(
    perDay.map((r) => [dayKey(new Date(r.day)), Number(r.count)]),
  );
  return {
    openJobs,
    companies,
    newPerDay: Array.from({ length: 14 }, (_, i) => {
      const d = new Date(Date.now() - (13 - i) * 86400000);
      return { day: dayKey(d), count: counts.get(dayKey(d)) ?? 0 };
    }),
    scoreBands: [
      {
        label: "50–69%",
        count: open.filter((m) => m.score >= 50 && m.score < 70).length,
      },
      {
        label: "70–84%",
        count: open.filter((m) => m.score >= 70 && m.score < 85).length,
      },
      { label: "85%+", count: open.filter((m) => m.score >= 85).length },
    ],
    topCompanies: [...byCompany]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, count]) => ({ name, count })),
    pipeline: apps.map((a) => ({ status: a.status, count: a._count._all })),
  };
});
app.get("/api/applications", async () => {
  const userId = currentUserId();
  return userId
    ? db.application.findMany({
        where: { userId },
        include: {
          job: { include: { company: true } },
          history: { orderBy: { createdAt: "desc" } },
        },
        orderBy: { updatedAt: "desc" },
      })
    : [];
});
app.get("/api/applications/:id", async (req: any, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Personal user is not configured" });
  const application = await db.application.findFirst({
    where: { id: req.params.id, userId },
    include: {
      job: { include: { company: true, skills: true } },
      history: { orderBy: { createdAt: "desc" } },
      documents: {
        orderBy: { createdAt: "desc" },
        select: { id: true, filename: true, mimeType: true, createdAt: true },
      },
      tailoredDraft: true,
      resume: { select: { id: true, filename: true } },
    },
  });
  if (!application)
    return reply.code(404).send({ error: "Application not found" });
  return application;
});
app.patch("/api/applications/:id", async (req: any, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Personal user is not configured" });
  const data = z
    .object({
      status: z.enum(applicationStatuses).optional(),
      notes: z.string().max(5000).nullable().optional(),
      appliedAt: z.coerce.date().nullable().optional(),
      interviewAt: z.coerce.date().nullable().optional(),
      followUpAt: z.coerce.date().nullable().optional(),
    })
    .refine(
      (value) => Object.keys(value).length > 0,
      "Provide at least one application field.",
    )
    .parse(req.body);
  const current = await db.application.findFirst({
    where: { id: req.params.id, userId },
  });
  if (!current) return reply.code(404).send({ error: "Application not found" });
  const updated = await db.$transaction(async (tx) => {
    const application = await tx.application.update({
      where: { id: current.id },
      data: {
        ...data,
        // Same rule as POST: stamp the first time an application becomes Applied.
        ...(data.status === "Applied" &&
        !current.appliedAt &&
        data.appliedAt === undefined
          ? { appliedAt: new Date() }
          : {}),
      },
    });
    if (data.status && data.status !== current.status)
      await tx.applicationHistory.create({
        data: {
          applicationId: current.id,
          fromStatus: current.status,
          toStatus: data.status,
          note: data.notes ?? undefined,
        },
      });
    return tx.application.findUnique({
      where: { id: application.id },
      include: { history: { orderBy: { createdAt: "desc" } } },
    });
  });
  return updated;
});
app.put("/api/applications/:id/draft", async (req: any, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Personal user is not configured" });
  const data = z
    .object({
      contentText: z.string().min(1).max(200000),
      sourceResumeId: z.string().uuid(),
      relevantSkills: z.array(z.string().max(80)).max(100),
      missingSkills: z.array(z.string().max(80)).max(100),
      relevantLineNumbers: z.array(z.number().int().positive()).max(10000),
    })
    .parse(req.body);
  const [application, resume] = await Promise.all([
    db.application.findFirst({ where: { id: req.params.id, userId } }),
    db.resume.findFirst({
      where: { id: data.sourceResumeId, userId, reviewedAt: { not: null } },
      select: { id: true },
    }),
  ]);
  if (!application)
    return reply.code(404).send({ error: "Application not found" });
  if (!resume)
    return reply
      .code(400)
      .send({ error: "Draft source must be a reviewed resume you own." });
  return db.tailoredResumeDraft.upsert({
    where: { applicationId: application.id },
    create: { applicationId: application.id, ...data },
    update: data,
  });
});
app.post(
  "/api/applications/:id/groq-suggestions",
  {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: "1 minute",
        keyGenerator: (request: any) =>
          String(request.headers["x-authenticated-user-id"] ?? request.ip),
      },
    },
  },
  async (req: any, reply) => {
    const userId = currentUserId();
    if (!userId)
      return reply.code(503).send({ error: "Personal user is not configured" });
    const body = z
      .object({
        shareResumeWithGroq: z.literal(true),
        resumeId: z.string().uuid(),
      })
      .parse(req.body);
    const application = await db.application.findFirst({
      where: { id: req.params.id, userId },
      include: {
        job: { include: { skills: true } },
        resume: { select: { id: true } },
        tailoredDraft: { select: { sourceResumeId: true } },
      },
    });
    if (!application)
      return reply.code(404).send({ error: "Application not found" });
    const resume = await db.resume.findFirst({
      where: { id: body.resumeId, userId, reviewedAt: { not: null } },
      select: { id: true, extractedText: true },
    });
    if (!resume)
      return reply.code(409).send({
        error: "Choose a reviewed resume before requesting AI suggestions.",
      });
    try {
      const suggestions = await generateGroqResumeSuggestions({
        resumeText: resume.extractedText,
        jobTitle: application.job.title,
        jobDescription: application.job.description,
        jobSkills: application.job.skills.map((skill) => skill.name),
      });
      return { provider: "Groq", suggestions };
    } catch (error) {
      if (error instanceof GroqResumeError)
        return reply.code(error.statusCode).send({ error: error.message });
      return reply.code(502).send({
        error: "Groq could not generate suggestions. Try again shortly.",
      });
    }
  },
);
app.get("/api/applications/:id/draft.docx", async (req: any, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Personal user is not configured" });
  const application = await db.application.findFirst({
    where: { id: req.params.id, userId },
    include: { tailoredDraft: true },
  });
  if (!application?.tailoredDraft)
    return reply.code(404).send({ error: "Tailored resume draft not found" });
  const file = await exportResumeDocx(
    application.tailoredDraft.contentText,
    application.tailoredDraft.relevantLineNumbers,
  );
  return reply
    .type(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    .header(
      "content-disposition",
      `attachment; filename="tailored-resume-${application.id}.docx"`,
    )
    .send(file);
});
app.post("/api/applications/:id/documents", async (req: any, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Personal user is not configured" });
  const application = await db.application.findFirst({
    where: { id: req.params.id, userId },
    select: { id: true },
  });
  if (!application)
    return reply.code(404).send({ error: "Application not found" });
  const file = await req.file();
  if (!file)
    return reply.code(400).send({ error: "Upload a PDF or DOCX attachment." });
  const extByMime: Record<string, string> = {
    "application/pdf": ".pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      ".docx",
  };
  const ext = extByMime[file.mimetype];
  if (!ext)
    return reply
      .code(415)
      .send({ error: "Only PDF or DOCX attachments are allowed." });
  const root = resolve(
    process.env.RESUME_STORAGE_DIR ?? "./private-resumes",
    "application-documents",
  );
  await mkdir(root, { recursive: true, mode: 0o700 });
  const storagePath = join(root, `${randomUUID()}${ext}`);
  const attachment = await file.toBuffer();
  if (!matchesFileType(attachment, file.mimetype))
    return reply
      .code(415)
      .send({ error: "The file content does not match its type." });
  await writeFile(storagePath, attachment, {
    flag: "wx",
    mode: 0o600,
  });
  try {
    return reply.code(201).send(
      await db.applicationDocument.create({
        data: {
          applicationId: application.id,
          filename: basename(file.filename).replace(/[\\/\r\n]/g, "_"),
          mimeType: file.mimetype,
          storagePath,
        },
        select: { id: true, filename: true, mimeType: true, createdAt: true },
      }),
    );
  } catch (error) {
    await (await import("node:fs/promises")).rm(storagePath, { force: true });
    throw error;
  }
});
app.get("/api/application-documents/:id/download", async (req: any, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Personal user is not configured" });
  const document = await db.applicationDocument.findFirst({
    where: { id: req.params.id, application: { userId } },
  });
  if (!document) return reply.code(404).send({ error: "Document not found" });
  const file = await readFile(document.storagePath);
  return reply
    .type(document.mimeType)
    .header(
      "content-disposition",
      `attachment; filename="${document.filename.replace(/["\\\r\n]/g, "_")}"`,
    )
    .send(file);
});
app.get("/api/reminders", async (req: any, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Personal user is not configured" });
  const days = z.coerce
    .number()
    .int()
    .min(0)
    .max(90)
    .default(7)
    .parse(req.query.days);
  const until = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return db.application.findMany({
    where: {
      userId,
      followUpAt: { lte: until },
      status: { notIn: ["Rejected", "Withdrawn", "Offer"] },
    },
    include: { job: { include: { company: true } } },
    orderBy: { followUpAt: "asc" },
  });
});
app.post(
  "/api/resumes",
  {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: "1 minute",
        keyGenerator: (request: any) =>
          String(request.headers["x-authenticated-user-id"] ?? request.ip),
      },
    },
  },
  async (req, reply) => {
    const userId = currentUserId();
    if (!userId)
      return reply.code(503).send({ error: "Personal user is not configured" });
    if ((await db.resume.count({ where: { userId } })) >= 5)
      return reply
        .code(409)
        .send({ error: "You can keep up to 5 resumes. Delete one first." });
    const file = await req.file();
    if (!file)
      return reply.code(400).send({ error: "Upload a PDF or DOCX file" });
    const allowed = [
      "application/pdf",
      "application/x-pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];
    if (!allowed.includes(file.mimetype))
      return reply.code(415).send({ error: "Only PDF and DOCX are accepted" });
    const buffer = await file.toBuffer();
    if (!matchesFileType(buffer, file.mimetype))
      return reply
        .code(415)
        .send({ error: "The file content does not match its type." });
    const parsed = await parseResume(buffer, file.mimetype).catch(() => null);
    if (!parsed)
      return reply.code(422).send({
        error:
          "We could not read text from this file. Export it again as a text-based PDF or DOCX.",
      });
    const root = resolve(process.env.RESUME_STORAGE_DIR ?? "./private-resumes");
    await mkdir(root, { recursive: true });
    const id = randomUUID();
    const storagePath = join(
      root,
      `${id}${file.mimetype.includes("pdf") ? ".pdf" : ".docx"}`,
    );
    await writeFile(storagePath, buffer, { flag: "wx", mode: 0o600 });
    const resume = await db.resume.create({
      data: {
        id,
        userId,
        filename: basename(file.filename),
        mimeType: file.mimetype,
        storagePath,
        extractedText: parsed.text,
        parsedData: parsed.fields,
      },
    });
    return reply
      .code(201)
      .send({ id: resume.id, filename: resume.filename, ...parsed });
  },
);
app.get("/api/resumes", async () => {
  const userId = currentUserId();
  return userId
    ? db.resume.findMany({
        where: { userId },
        select: {
          id: true,
          filename: true,
          parsedData: true,
          reviewedAt: true,
          createdAt: true,
        },
      })
    : [];
});
app.put("/api/resumes/:id/review", async (req: any, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Personal user is not configured" });
  const fields = z
    .object({
      name: z.string().max(120).optional(),
      email: z.string().email().optional().or(z.literal("")),
      phone: z.string().max(32).optional(),
      skills: z.array(z.string().max(80)),
      workExperience: z.array(z.unknown()),
      education: z.array(z.unknown()),
      certifications: z.array(z.unknown()),
      projects: z.array(z.unknown()),
      achievements: z.array(z.unknown()),
    })
    .parse(req.body);
  const updated = await db.resume.updateMany({
    where: { id: req.params.id, userId },
    data: { parsedData: fields as any, reviewedAt: new Date() },
  });
  if (!updated.count)
    return reply.code(404).send({ error: "Resume not found" });
  // Matching reads the profile's skills, so a confirmed resume must feed them (existing skills are kept).
  const have = new Set(
    (
      await db.userSkill.findMany({ where: { userId }, select: { name: true } })
    ).map((skill) => skill.name.toLowerCase()),
  );
  const add = [
    ...new Set(fields.skills.map((name) => name.trim()).filter(Boolean)),
  ].filter((name) => !have.has(name.toLowerCase()));
  if (add.length)
    await db.userSkill.createMany({
      data: add.map((name) => ({ name, userId })),
      skipDuplicates: true,
    });
  if (fields.name?.trim())
    await db.userProfile.upsert({
      where: { userId },
      create: { userId, name: fields.name.trim() },
      update: {},
    });
  return { reviewed: true, skillsAdded: add.length };
});
app.get("/api/resumes/:id/file", async (req: any, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Personal user is not configured" });
  const resume = await db.resume.findFirst({
    where: { id: req.params.id, userId },
  });
  if (!resume) return reply.code(404).send({ error: "Resume not found" });
  const root = resolve(process.env.RESUME_STORAGE_DIR ?? "./private-resumes");
  if (!resolve(resume.storagePath).startsWith(root + sep))
    return reply.code(403).send({ error: "Invalid storage path" });
  const file = await readFile(resume.storagePath);
  return reply
    .type(resume.mimeType)
    .header(
      "content-disposition",
      `attachment; filename="${resume.filename.replace(/["\\\r\n]/g, "_")}"`,
    )
    .send(file);
});
const recalculating = new Set<string>();
async function recalcMatches(userId: string) {
  if (recalculating.has(userId)) return null;
  recalculating.add(userId);
  try {
    const p = await db.userProfile.findUnique({ where: { userId } });
    if (!p) return null;
    const [skills, reviewedResume] = await Promise.all([
      db.userSkill.findMany({ where: { userId } }),
      db.resume.findFirst({
        where: { userId, reviewedAt: { not: null } },
        orderBy: { reviewedAt: "desc" },
        select: { parsedData: true },
      }),
    ]);
    const reviewedSkills = Array.isArray(
      (reviewedResume?.parsedData as any)?.skills,
    )
      ? (reviewedResume!.parsedData as any).skills.filter(
          (skill: unknown): skill is string =>
            typeof skill === "string" && skill.trim().length > 0,
        )
      : [];
    const candidateSkills = [
      ...new Set([...skills.map((skill) => skill.name), ...reviewedSkills]),
    ];
    const config = ((
      await db.systemSetting
        .findUnique({ where: { key: "matching" } })
        ?.catch(() => null)
    )?.value as any) ?? {
      threshold: 70,
      weights: {
        skills: 0.4,
        title: 0.25,
        experience: 0.15,
        location: 0.1,
        workMode: 0.1,
      },
    };
    // Paged: one query for every job's description made the pooler drop the connection.
    const jobs: Awaited<ReturnType<typeof loadJobPage>> = [];
    const loadJobPage = (cursor?: string) =>
      db.job.findMany({
        where: {
          isOpen: true,
          company: {
            active: true,
            isProductCompany: true,
            classificationVerified: true,
            verificationStatus: "Verified",
            source: { is: { active: true } },
          },
        },
        select: {
          id: true,
          title: true,
          skills: { select: { name: true } },
          locations: true,
          workMode: true,
          minExperience: true,
          maxExperience: true,
          company: {
            select: {
              isProductCompany: true,
              classificationVerified: true,
              active: true,
            },
          },
        },
        orderBy: { id: "asc" },
        take: 2000,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
    for (let page = await loadJobPage(); page.length;) {
      jobs.push(...page);
      page = await loadJobPage(page[page.length - 1].id);
    }
    const rows = jobs.map((job) => {
      const result = scoreJob(
        { ...job, description: "", skills: job.skills.map((x) => x.name) },
        {
          roles: p.preferredRoles,
          skills: candidateSkills,
          locations: p.preferredLocations,
          workModes: p.workModes,
          minExperience: p.minExperience ?? undefined,
          maxExperience: p.maxExperience ?? undefined,
          threshold: config.threshold,
          weights: config.weights,
        },
      );
      return {
        userId,
        jobId: job.id,
        score: result.score,
        breakdown: result.components as any,
        explanation: result as any,
      };
    });
    // Hard-filtered jobs score 0 and are never shown, so only scored rows are stored (hundreds, not thousands).
    const scoredRows = rows.filter((row) => row.score > 0);
    // One round trip per 1000 rows instead of one per job; the remote database made per-job upserts take minutes.
    const chunks = [];
    for (let i = 0; i < scoredRows.length; i += 1000)
      chunks.push(
        db.jobMatch.createMany({ data: scoredRows.slice(i, i + 1000) }),
      );
    await db.$transaction([
      db.jobMatch.deleteMany({ where: { userId } }),
      ...chunks,
    ]);
    return { matched: scoredRows.length };
  } finally {
    recalculating.delete(userId);
  }
}
app.post(
  "/api/matches/recalculate",
  {
    config: {
      rateLimit: {
        max: 3,
        timeWindow: "1 minute",
        keyGenerator: (request: any) =>
          String(request.headers["x-authenticated-user-id"] ?? request.ip),
      },
    },
  },
  async (_req, reply) => {
    const userId = currentUserId();
    if (!userId)
      return reply.code(503).send({ error: "Personal user is not configured" });
    const hasProfile = await db.userProfile.count({ where: { userId } });
    if (!hasProfile)
      return reply
        .code(409)
        .send({ error: "Complete a profile before matching" });
    // Scoring all jobs takes a while, so it runs in the background and the page does not wait.
    void recalcMatches(userId).catch((error) =>
      app.log.error({ error: safeErrorMessage(error) }, "Match refresh failed"),
    );
    return reply.code(202).send({ started: true });
  },
);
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
const telegramCall = (method: string, body?: unknown) =>
  fetch(
    `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(10000),
    },
  );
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
    return reply.code(502).send({ error: "Could not read Telegram updates." });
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
async function notifyUserOfNewJobs(
  userId: string,
  newlyInsertedJobIds: string[],
) {
  if (!process.env.TELEGRAM_BOT_TOKEN) return 0;
  const pref = await db.notificationPreference.findUnique({
    where: { userId },
  });
  if (!pref?.enabled || !pref.telegramChatId) return 0;
  const now = new Date();
  const digest =
    ["daily", "weekly"].includes(pref.frequency) && pref.dailyDigest;
  // Sync runs hourly, so digests go out once, in one UTC hour (default 03:00 = 08:30 IST),
  // and cover everything discovered in the period, not just this run's inserts.
  const digestHour = Number(process.env.DIGEST_UTC_HOUR ?? 3);
  if (digest && now.getUTCHours() !== digestHour) return 0;
  if (!digest && newlyInsertedJobIds.length === 0) return 0;
  const since = new Date(
    now.getTime() - (pref.frequency === "weekly" ? 7 : 1) * 24 * 3600 * 1000,
  );
  const matches = await db.jobMatch.findMany({
    where: {
      userId,
      score: { gte: pref.minimumScore },
      job: digest
        ? { isOpen: true, discoveredAt: { gte: since } }
        : { isOpen: true },
      ...(digest ? {} : { jobId: { in: [...new Set(newlyInsertedJobIds)] } }),
    },
    include: { job: { include: { company: true } } },
    orderBy: { score: "desc" },
    take: 200,
  });
  const qualifyingMatches = digest
    ? matches
    : selectNewlyMatchedJobs(matches, newlyInsertedJobIds, pref.minimumScore);
  const period = (pref.frequency === "weekly" ? "weekly" : "daily") as
    "daily" | "weekly";
  const candidates = digest
    ? qualifyingMatches.length
      ? [
          {
            key: notificationDedupeKey(
              userId,
              qualifyingMatches[0].jobId,
              period,
              now,
            ),
            job: qualifyingMatches[0].job,
            text: `JobHack ${period} digest (${qualifyingMatches.length} new matching jobs)\n${qualifyingMatches
              .slice(0, 30)
              .map(
                (match) =>
                  `${match.score}% · ${match.job.title} — ${match.job.company.name}\n${match.job.locations.join(", ") || "Location not specified"}\n${match.job.url}`,
              )
              .join("\n\n")}`,
          },
        ]
      : []
    : qualifyingMatches.map((match) => ({
        key: notificationDedupeKey(userId, match.jobId, "instant", now),
        job: match.job,
        text: `${match.score}% match · ${match.job.title} — ${match.job.company.name}\n${match.job.locations.join(", ") || "Location not specified"}\n${match.job.url}`,
      }));
  let sent = 0;
  for (const item of candidates) {
    try {
      await db.notificationLog.create({
        data: {
          userId,
          jobId: item.job.id,
          channel: "telegram",
          dedupeKey: item.key,
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === "P2002") continue;
      throw error;
    }
    // A network error must also release the dedupe row, or the job is never retried.
    const response = await fetch(
      `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: pref.telegramChatId,
          text: item.text,
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(10000),
      },
    ).catch(() => null);
    if (!response?.ok) {
      await db.notificationLog.delete({ where: { dedupeKey: item.key } });
      continue;
    }
    sent++;
  }
  return sent;
}
app.delete("/api/resumes/:id", async (req: any, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Personal user is not configured" });
  const resume = await db.resume.findFirst({
    where: { id: req.params.id, userId },
    select: { id: true, storagePath: true },
  });
  if (!resume) return reply.code(404).send({ error: "Resume not found" });
  await db.resume.delete({ where: { id: resume.id } });
  const { rm } = await import("node:fs/promises");
  await rm(resume.storagePath, { force: true });
  return reply.code(204).send();
});
app.delete("/api/me", async (req: any, reply) => {
  const userId = currentUserId();
  if (!userId)
    return reply.code(503).send({ error: "Personal user is not configured" });
  z.object({ confirm: z.literal("DELETE") }).parse(req.body);
  if (currentUserRole() === "admin")
    return reply
      .code(409)
      .send({ error: "Admins cannot delete their own account here." });
  const [resumes, documents] = await Promise.all([
    db.resume.findMany({ where: { userId }, select: { storagePath: true } }),
    db.applicationDocument.findMany({
      where: { application: { userId } },
      select: { storagePath: true },
    }),
  ]);
  // Rows cascade from the user; stored files do not, so remove them explicitly.
  await db.user.delete({ where: { id: userId } });
  const { rm } = await import("node:fs/promises");
  await Promise.all(
    [...resumes, ...documents].map((f) => rm(f.storagePath, { force: true })),
  );
  return reply.code(204).send();
});
app.get("/api/admin/users", async (_req, reply) => {
  if (!requireAdmin(reply)) return;
  return db.user.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      emailVerified: true,
      banned: true,
      createdAt: true,
      _count: { select: { resumes: true, applications: true } },
    },
  });
});
app.get("/api/scheduler/runs", async (req, reply) => {
  if (!requireAdmin(reply)) return;
  return db.schedulerExecution.findMany({
    orderBy: { startedAt: "desc" },
    take: 30,
    select: {
      id: true,
      status: true,
      startedAt: true,
      finishedAt: true,
      companiesProcessed: true,
      successfulCompanies: true,
      failedCompanies: true,
      jobsDiscovered: true,
      jobsInserted: true,
      jobsUpdated: true,
      duplicatesIgnored: true,
      invalidJobs: true,
      notificationsSent: true,
      details: true,
      error: true,
    },
  });
});
app.post("/api/scheduler/run", async (req, reply) => {
  const token = process.env.JOB_HUNTER_API_TOKEN;
  if (!token || !safeEqual(req.headers.authorization ?? "", `Bearer ${token}`))
    return reply.code(401).send({ error: "Unauthorized" });
  if (schedulerRunning)
    return reply
      .code(409)
      .send({ error: "A scheduled sync is already running." });
  schedulerRunning = true;
  let schedulerExecutionId: string | undefined;
  // Runs in the background by default: a full sync takes minutes, longer than a host's request timeout.
  const run = async (): Promise<{ status: number; payload: unknown }> => {
    try {
      await db.schedulerExecution.updateMany({
        where: {
          status: "running",
          startedAt: { lt: new Date(Date.now() - 30 * 60 * 1000) },
        },
        data: {
          status: "failed",
          finishedAt: new Date(),
          error:
            "Marked failed after exceeding the 30 minute scheduler lock timeout.",
        },
      });
      try {
        const execution = await db.schedulerExecution.create({
          data: { status: "running" },
          select: { id: true },
        });
        schedulerExecutionId = execution.id;
      } catch (error) {
        if ((error as { code?: string }).code === "P2002")
          return {
            status: 409,
            payload: { error: "A scheduled sync is already running." },
          };
        throw error;
      }
      const port = Number(process.env.API_PORT ?? 4000);
      const companies = await db.company.findMany({
        where: {
          active: true,
          isProductCompany: true,
          classificationVerified: true,
          verificationStatus: "Verified",
          source: { is: { active: true } },
        },
        select: { id: true, name: true },
      });
      const results: any[] = [];
      const newlyInsertedJobIds: string[] = [];
      const internalHeaders = process.env.API_BEARER_TOKEN
        ? { authorization: `Bearer ${process.env.API_BEARER_TOKEN}` }
        : undefined;
      let nextCompany = 0;
      const syncWorker = async () => {
        while (nextCompany < companies.length) {
          const company = companies[nextCompany++];
          // Retry database or network blips twice; an interrupted board would otherwise wait a whole hour.
          for (let attempt = 0; ; attempt++) {
            try {
              const r = await fetch(
                `http://127.0.0.1:${port}/api/companies/${company.id}/sync`,
                {
                  method: "POST",
                  headers: {
                    ...(internalHeaders ?? {}),
                    "content-type": "application/json",
                  },
                  body: "{}",
                },
              );
              const body = await r.json();
              if (r.status >= 500 && attempt < 2) {
                await new Promise((resolve) => setTimeout(resolve, 3000));
                continue;
              }
              if (r.ok && Array.isArray(body.insertedJobIds))
                newlyInsertedJobIds.push(...body.insertedJobIds);
              results.push({ company: company.name, status: r.status, body });
            } catch (e) {
              if (attempt < 2) {
                await new Promise((resolve) => setTimeout(resolve, 3000));
                continue;
              }
              results.push({
                company: company.name,
                error: safeErrorMessage(e),
              });
            }
            break;
          }
        }
      };
      // shortcut: eight boards at a time, raise once the database pool allows more.
      await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(syncWorker));
      const users = await db.user.findMany({
        where: {
          ...(verificationRequired ? { emailVerified: true } : {}),
          banned: false,
        },
        select: { id: true },
      });
      for (let i = 0; i < users.length; i += 2)
        await Promise.all(
          users
            .slice(i, i + 2)
            .map((user) =>
              recalcMatches(user.id).catch((error) =>
                app.log.error(
                  { error: safeErrorMessage(error) },
                  "Match refresh failed",
                ),
              ),
            ),
        );
      let notifications = { sent: 0 };
      for (const user of users)
        notifications.sent += await notifyUserOfNewJobs(
          user.id,
          newlyInsertedJobIds,
        );
      const hasSyncFailure = results.some(
        (result: any) => result.error || result.status !== 200,
      );
      const runMetrics = results.reduce(
        (totals: any, result: any) => {
          const body = result.body;
          if (result.status === 200) totals.successfulCompanies += 1;
          else totals.failedCompanies += 1;
          totals.jobsDiscovered += body?.jobsDiscovered ?? 0;
          totals.jobsInserted += body?.jobsInserted ?? 0;
          totals.jobsUpdated += body?.jobsUpdated ?? 0;
          totals.duplicatesIgnored += body?.duplicatesIgnored ?? 0;
          totals.invalidJobs += body?.invalidJobs ?? 0;
          return totals;
        },
        {
          successfulCompanies: 0,
          failedCompanies: 0,
          jobsDiscovered: 0,
          jobsInserted: 0,
          jobsUpdated: 0,
          duplicatesIgnored: 0,
          invalidJobs: 0,
        },
      );
      const executionStatus = hasSyncFailure
        ? runMetrics.successfulCompanies > 0
          ? "partial"
          : "failed"
        : "succeeded";
      await db.schedulerExecution.update({
        where: { id: schedulerExecutionId! },
        data: {
          status: executionStatus,
          finishedAt: new Date(),
          companiesProcessed: results.length,
          ...runMetrics,
          notificationsSent: notifications.sent,
          details: results as any,
        },
      });
      return {
        status: hasSyncFailure ? 502 : 200,
        payload: {
          executionId: schedulerExecutionId,
          companies: results.length,
          results,
          newlyDiscoveredJobs: newlyInsertedJobIds.length,
          notifications,
        },
      };
    } catch (error) {
      if (schedulerExecutionId) {
        await db.schedulerExecution
          .update({
            where: { id: schedulerExecutionId },
            data: {
              status: "failed",
              finishedAt: new Date(),
              error: safeErrorMessage(error).slice(0, 2000),
            },
          })
          .catch(() => undefined);
      }
      throw error;
    } finally {
      schedulerRunning = false;
    }
  };
  if ((req.query as any)?.wait === "true") {
    const out = await run();
    return reply.code(out.status).send(out.payload);
  }
  void run().catch((error) =>
    app.log.error({ error: safeErrorMessage(error) }, "Scheduled sync failed"),
  );
  return reply.code(202).send({ started: true });
});
if (process.env.NODE_ENV !== "test" && process.env.START_API !== "false") {
  const port = Number(process.env.API_PORT ?? 4000);
  const host = process.env.API_HOST ?? "127.0.0.1";
  if (host !== "127.0.0.1" && !process.env.API_BEARER_TOKEN)
    throw new Error(
      "Set API_BEARER_TOKEN before binding the API outside loopback.",
    );
  await app.listen({ port, host });
}
