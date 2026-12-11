import { scoreJob } from "../../domain/matching";
import { db } from "../context";

const recalculating = new Set<string>();
export async function recalcMatches(userId: string) {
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
