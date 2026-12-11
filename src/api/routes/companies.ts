import { z } from "zod";
import {
  checkPublicJobUrl,
  dedupeJobs,
  retryOperation,
} from "../../connectors/types";
import { isPublicHttpsUrl } from "../security";
import {
  app,
  connectors,
  db,
  requireAdmin,
  safeErrorMessage,
} from "../context";

// Company directory and admin changes.
export function registerCompanyRoutes() {
  app.get("/api/companies", async (req: any) => {
    const review = req.query.review === "true";
    const [companies, open] = await Promise.all([
      db.company.findMany({
        where: review ? { classificationVerified: false } : {},
        include: { source: true },
        orderBy: [{ priority: "desc" }, { name: "asc" }],
      }),
      db.job.groupBy({
        by: ["companyId"],
        where: { isOpen: true },
        _count: { _all: true },
      }),
    ]);
    // Live count; verifiedJobCount is only the number seen when the board was first verified.
    const openByCompany = new Map(
      open.map((r) => [r.companyId, r._count._all]),
    );
    return companies.map((c) => ({
      ...c,
      openJobs: openByCompany.get(c.id) ?? 0,
    }));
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
          .enum([
            "greenhouse",
            "lever",
            "ashby",
            "smartrecruiters",
            "jooble",
            "workday",
            "amazon",
          ])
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
          .enum([
            "greenhouse",
            "lever",
            "ashby",
            "smartrecruiters",
            "jooble",
            "workday",
            "amazon",
          ])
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
        provider: z.enum([
          "greenhouse",
          "lever",
          "ashby",
          "smartrecruiters",
          "jooble",
          "workday",
          "amazon",
        ]),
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
      db.jobSource.update({
        where: { companyId: company.id },
        data: { active },
      }),
    ]);
    return { companyId: company.id, active, sourceActive: source.active };
  });
}
