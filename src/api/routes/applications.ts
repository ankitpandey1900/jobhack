import { z } from "zod";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import {
  applicationRequestSchema,
  applicationStatuses,
  keepFurtherStatus,
} from "../../domain/applications";
import { exportResumeDocx } from "../docxExport";
import { matchesFileType } from "../security";
import {
  generateGroqResumeSuggestions,
  GroqResumeError,
} from "../../lib/groq-resume";
import { app, currentUserId, db } from "../context";

// Application tracker, drafts, documents and reminders.
export function registerApplicationRoutes() {
  app.post("/api/applications", async (req, reply) => {
    const userId = currentUserId();
    if (!userId)
      return reply.code(503).send({ error: "Personal user is not configured" });
    const data = applicationRequestSchema.parse(req.body);
    const current = await db.application.findUnique({
      where: { userId_jobId: { userId, jobId: data.jobId } },
    });
    const status = current
      ? keepFurtherStatus(current.status, data.status)
      : data.status;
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
        status,
        appliedAt:
          status === "Applied"
            ? (current?.appliedAt ?? new Date())
            : current?.appliedAt,
        ...(status !== current?.status
          ? {
              history: {
                create: {
                  fromStatus: current?.status ?? null,
                  toStatus: status,
                },
              },
            }
          : {}),
      },
    });
    return reply.code(current ? 200 : 201).send(result);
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
    if (!current)
      return reply.code(404).send({ error: "Application not found" });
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
        return reply
          .code(503)
          .send({ error: "Personal user is not configured" });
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
      return reply
        .code(400)
        .send({ error: "Upload a PDF or DOCX attachment." });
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
  app.get(
    "/api/application-documents/:id/download",
    async (req: any, reply) => {
      const userId = currentUserId();
      if (!userId)
        return reply
          .code(503)
          .send({ error: "Personal user is not configured" });
      const document = await db.applicationDocument.findFirst({
        where: { id: req.params.id, application: { userId } },
      });
      if (!document)
        return reply.code(404).send({ error: "Document not found" });
      const file = await readFile(document.storagePath);
      return reply
        .type(document.mimeType)
        .header(
          "content-disposition",
          `attachment; filename="${document.filename.replace(/["\\\r\n]/g, "_")}"`,
        )
        .send(file);
    },
  );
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
}
