import { z } from "zod";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { basename, join, resolve, sep } from "node:path";
import { parseResume } from "../resume";
import { matchesFileType } from "../security";
import { app, currentUserId, db, safeErrorMessage } from "../context";
import { recalcMatches } from "../services/matchingService";

// Resume upload, review, download and match recalculation.
export function registerResumeRoutes() {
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
        return reply
          .code(503)
          .send({ error: "Personal user is not configured" });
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
        return reply
          .code(415)
          .send({ error: "Only PDF and DOCX are accepted" });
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
      const root = resolve(
        process.env.RESUME_STORAGE_DIR ?? "./private-resumes",
      );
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
        await db.userSkill.findMany({
          where: { userId },
          select: { name: true },
        })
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
        return reply
          .code(503)
          .send({ error: "Personal user is not configured" });
      const hasProfile = await db.userProfile.count({ where: { userId } });
      if (!hasProfile)
        return reply
          .code(409)
          .send({ error: "Complete a profile before matching" });
      // Scoring all jobs takes a while, so it runs in the background and the page does not wait.
      void recalcMatches(userId).catch((error) =>
        app.log.error(
          { error: safeErrorMessage(error) },
          "Match refresh failed",
        ),
      );
      return reply.code(202).send({ started: true });
    },
  );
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
}
