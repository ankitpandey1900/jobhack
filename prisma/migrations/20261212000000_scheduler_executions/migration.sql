CREATE TABLE "SchedulerExecution" (
    "id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "companiesProcessed" INTEGER NOT NULL DEFAULT 0,
    "successfulCompanies" INTEGER NOT NULL DEFAULT 0,
    "failedCompanies" INTEGER NOT NULL DEFAULT 0,
    "jobsDiscovered" INTEGER NOT NULL DEFAULT 0,
    "jobsInserted" INTEGER NOT NULL DEFAULT 0,
    "jobsUpdated" INTEGER NOT NULL DEFAULT 0,
    "duplicatesIgnored" INTEGER NOT NULL DEFAULT 0,
    "invalidJobs" INTEGER NOT NULL DEFAULT 0,
    "notificationsSent" INTEGER NOT NULL DEFAULT 0,
    "details" JSONB,
    "error" TEXT,
    CONSTRAINT "SchedulerExecution_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SchedulerExecution_startedAt_idx" ON "SchedulerExecution"("startedAt");

-- A unique running status acts as a cross-process lock for the single daily sync.
CREATE UNIQUE INDEX "SchedulerExecution_one_running_idx"
    ON "SchedulerExecution"("status")
    WHERE "status" = 'running';

CREATE UNIQUE INDEX "IngestionRun_one_running_per_company_idx"
    ON "IngestionRun"("companyId")
    WHERE "status" = 'running';
