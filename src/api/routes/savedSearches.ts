import { z } from "zod";
import { app, currentUserId, db } from "../context";
import { savedFilters } from "../services/jobSearch";

// Searches a person wants Telegram alerts for.
const maxPerPerson = 10;
export function registerSavedSearchRoutes() {
  app.get("/api/saved-searches", async (_req, reply) => {
    const userId = currentUserId();
    if (!userId) return reply.code(401).send({ error: "Sign in first." });
    return db.savedSearch.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, filters: true, createdAt: true },
    });
  });
  app.post("/api/saved-searches", async (req, reply) => {
    const userId = currentUserId();
    if (!userId) return reply.code(401).send({ error: "Sign in first." });
    const data = z
      .object({ name: z.string().trim().min(1).max(80), filters: savedFilters })
      .parse(req.body);
    if ((await db.savedSearch.count({ where: { userId } })) >= maxPerPerson)
      return reply
        .code(409)
        .send({ error: `You can keep up to ${maxPerPerson} saved searches.` });
    return reply
      .code(201)
      .send(await db.savedSearch.create({ data: { ...data, userId } }));
  });
  app.delete("/api/saved-searches/:id", async (req: any, reply) => {
    const userId = currentUserId();
    if (!userId) return reply.code(401).send({ error: "Sign in first." });
    const result = await db.savedSearch.deleteMany({
      where: { id: req.params.id, userId },
    });
    return result.count
      ? reply.code(204).send()
      : reply.code(404).send({ error: "Saved search not found." });
  });
}
