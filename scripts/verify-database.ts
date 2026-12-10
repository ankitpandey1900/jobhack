import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

async function main() {
  await db.$connect();
  const [
    companies,
    totalJobs,
    openJobs,
    matches,
    savedJobs,
    userCount,
    reviewedResumes,
    profileCount,
    latestExecution,
  ] = await Promise.all([
    db.company.findMany({
      where: { active: true },
      include: {
        source: true,
        _count: { select: { jobs: { where: { isOpen: true } } } },
      },
      orderBy: { name: "asc" },
    }),
    db.job.count(),
    db.job.count({ where: { isOpen: true } }),
    db.jobMatch.count(),
    db.savedJob.count(),
    db.user.count(),
    db.resume.count({ where: { reviewedAt: { not: null } } }),
    db.userProfile.count(),
    db.schedulerExecution.findFirst({ orderBy: { startedAt: "desc" } }),
  ]);
  process.stdout.write(
    `${JSON.stringify(
      {
        connected: true,
        companyCount: await db.company.count(),
        activeCompanies: companies.map((company) => ({
          name: company.name,
          verificationStatus: company.verificationStatus,
          provider: company.source?.provider ?? null,
          boardConfigured: Boolean(company.source?.boardId),
          activeJobs: company._count.jobs,
        })),
        totalJobs,
        openJobs,
        matches,
        savedJobs,
        userCount,
        profileCount,
        reviewedResumes,
        latestSchedulerExecution: latestExecution
          ? {
              status: latestExecution.status,
              startedAt: latestExecution.startedAt,
              finishedAt: latestExecution.finishedAt,
              companiesProcessed: latestExecution.companiesProcessed,
              jobsInserted: latestExecution.jobsInserted,
              error: latestExecution.error,
            }
          : null,
      },
      null,
      2,
    )}\n`,
  );
}

main().finally(() => db.$disconnect());
