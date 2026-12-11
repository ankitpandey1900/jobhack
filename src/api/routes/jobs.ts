import { z } from "zod";
import { Prisma } from "@prisma/client";
import { matchWeights, normLoc } from "../../domain/matching";
import { createResumeDraft } from "../../domain/resumeTailoring";
import { app, currentUserId, db } from "../context";

// Job search, detail, tailoring and saved jobs.
export function registerJobRoutes() {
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
        kind: z.enum(["product", "services"]).optional(),
        // Jobs that ask for at most this many years. Jobs with no stated experience always stay.
        maxExp: z.coerce.number().int().min(0).max(30).optional(),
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
        ...(query.kind === "services"
          ? { businessModel: "Services" }
          : query.kind === "product"
            ? { businessModel: { startsWith: "Product" } }
            : {}),
      },
      ...(query.maxExp !== undefined
        ? {
            AND: [
              {
                OR: [
                  { minExperience: null },
                  { minExperience: { lte: query.maxExp } },
                ],
              },
            ],
          }
        : {}),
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
      company: { select: { name: true, category: true, website: true } },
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
        (!query.india ||
          job.locations.some((l: string) => indiaPlace.test(l))) &&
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
        company: { select: { name: true, category: true, website: true } },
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
}
