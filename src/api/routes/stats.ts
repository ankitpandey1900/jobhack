import { Prisma } from "@prisma/client";
import { app, currentUserId, db } from "../context";

// Overview numbers for the dashboard.
export function registerStatsRoutes() {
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
}
