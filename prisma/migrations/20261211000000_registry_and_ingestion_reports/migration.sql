ALTER TABLE "Company"
  ADD COLUMN "atsProvider" TEXT,
  ADD COLUMN "verificationStatus" TEXT NOT NULL DEFAULT 'Unverified',
  ADD COLUMN "verificationEvidenceUrl" TEXT,
  ADD COLUMN "verificationNotes" TEXT,
  ADD COLUMN "verificationCheckedAt" TIMESTAMP(3),
  ADD COLUMN "verifiedAt" TIMESTAMP(3),
  ADD COLUMN "verifiedJobCount" INTEGER,
  ADD COLUMN "companyOrigin" TEXT NOT NULL DEFAULT 'Unknown',
  ADD COLUMN "businessModel" TEXT NOT NULL DEFAULT 'Unverified',
  ADD COLUMN "priorityLevel" TEXT NOT NULL DEFAULT 'Low';

ALTER TABLE "Company" ALTER COLUMN "active" SET DEFAULT false;
ALTER TABLE "JobSource" ALTER COLUMN "active" SET DEFAULT false;
UPDATE "Company" SET "verificationStatus" = 'Pending' WHERE "verificationStatus" = 'Verification pending';
UPDATE "Company" SET "active" = false;
UPDATE "JobSource" SET "active" = false;

ALTER TABLE "IngestionRun"
  ADD COLUMN "jobsInserted" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "jobsUpdated" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "duplicatesIgnored" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "invalidJobs" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "durationMs" INTEGER;
