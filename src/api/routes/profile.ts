import { z } from "zod";
import {
  app,
  currentUserId,
  currentUserRole,
  db,
  requireAdmin,
} from "../context";

// Profile, matching settings and account deletion.
export function registerProfileRoutes() {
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
      phone: z.string().max(40).optional(),
      noticePeriod: z.string().max(60).optional(),
      currentCtc: z.string().max(60).optional(),
      expectedCtc: z.string().max(60).optional(),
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
}
