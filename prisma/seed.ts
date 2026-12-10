import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { companyRegistrySeeds } from "../src/domain/companies";

const db = new PrismaClient();
const checkedAt = new Date("2026-12-10T00:00:00.000Z");
const curatedSeedNames = new Set([
  "Freshworks",
  "Zoho",
  "Razorpay",
  "PhonePe",
  "Postman",
  "BrowserStack",
  "Atlassian",
  "Groww",
  "Zerodha",
  "Chargebee",
]);

async function main() {
  const created = await db.company.createMany({
    data: companyRegistrySeeds.map((company) => ({
      name: company.name,
      website: company.website,
      careersUrl: company.careersUrl,
      category: company.category,
      companyOrigin: company.companyOrigin,
      businessModel: company.businessModel,
      priorityLevel: company.priorityLevel,
      priority: company.priority,
      active: false,
      classificationVerified: company.classificationVerified,
      isProductCompany: company.isProductCompany,
      atsProvider: company.atsProvider,
      verificationStatus: company.verificationStatus,
      verificationEvidenceUrl: company.verificationEvidenceUrl,
      verificationNotes: company.verificationNotes,
      verificationCheckedAt:
        company.verificationStatus === "Verified" ? checkedAt : null,
      verifiedAt: company.verificationStatus === "Verified" ? checkedAt : null,
      verifiedJobCount: company.verifiedJobCount,
    })),
    skipDuplicates: true,
  });
  const explicitlyActiveSeeds = companyRegistrySeeds
    .filter((company) => company.active === true)
    .map((company) => company.name);
  const activeOtherCompanies = await db.company.findMany({
    where: { active: true, name: { notIn: explicitlyActiveSeeds } },
    select: { id: true },
  });
  if (activeOtherCompanies.length) {
    const ids = activeOtherCompanies.map((company) => company.id);
    await db.$transaction([
      db.company.updateMany({
        where: { id: { in: ids } },
        data: { active: false },
      }),
      db.jobSource.updateMany({
        where: { companyId: { in: ids } },
        data: { active: false },
      }),
    ]);
  }

  // Only the three researched supported boards are configured in this seed.
  let companies = await db.company.findMany({
    where: {
      name: { in: companyRegistrySeeds.map((company) => company.name) },
    },
    include: { source: true },
  });
  const byName = new Map(companies.map((company) => [company.name, company]));
  for (const seed of companyRegistrySeeds.filter((company) => company.source)) {
    const company = byName.get(seed.name);
    if (!company) continue;
    if (!company.source || !company.source.boardId?.trim()) {
      await db.jobSource.upsert({
        where: { companyId: company.id },
        create: {
          companyId: company.id,
          provider: seed.source!,
          boardId: seed.boardId,
          active: false,
        },
        update: {
          provider: seed.source!,
          boardId: seed.boardId,
          active: false,
        },
      });
    }
  }

  companies = await db.company.findMany({
    where: {
      name: { in: companyRegistrySeeds.map((company) => company.name) },
    },
    include: { source: true },
  });
  const existingByName = new Map(
    companies.map((company) => [company.name, company]),
  );
  const curatedSeeds = companyRegistrySeeds.filter((company) =>
    curatedSeedNames.has(company.name),
  );
  const companyUpdates = [];
  const sourceUpdates = [];
  const activatedNames: string[] = [];

  for (const seed of curatedSeeds) {
    const company = existingByName.get(seed.name);
    if (!company) continue;
    const exactVerifiedSource =
      seed.active === true &&
      seed.verificationStatus === "Verified" &&
      company.source?.provider === seed.source &&
      company.source?.boardId === seed.boardId;
    const isVerifiedSourceSeed = seed.verificationStatus === "Verified";
    companyUpdates.push(
      db.company.update({
        where: { id: company.id },
        data: {
          website: seed.website,
          careersUrl: seed.careersUrl,
          category: seed.category,
          companyOrigin: seed.companyOrigin,
          businessModel: seed.businessModel,
          priorityLevel: seed.priorityLevel,
          priority: seed.priority,
          atsProvider: seed.atsProvider,
          verificationStatus:
            isVerifiedSourceSeed && !exactVerifiedSource
              ? "Pending"
              : seed.verificationStatus,
          verificationEvidenceUrl: seed.verificationEvidenceUrl,
          verificationNotes: seed.verificationNotes,
          verificationCheckedAt: isVerifiedSourceSeed ? checkedAt : null,
          verifiedAt:
            isVerifiedSourceSeed && exactVerifiedSource ? checkedAt : null,
          verifiedJobCount:
            isVerifiedSourceSeed && exactVerifiedSource
              ? seed.verifiedJobCount
              : null,
          classificationVerified: seed.classificationVerified,
          isProductCompany: seed.isProductCompany,
          active: exactVerifiedSource,
        },
      }),
    );
    if (seed.source && company.source) {
      sourceUpdates.push(
        db.jobSource.update({
          where: { companyId: company.id },
          data: {
            active: exactVerifiedSource,
            ...(!exactVerifiedSource && seed.active
              ? {
                  lastSyncError:
                    "Configured board does not match the verified seed.",
                }
              : {}),
            ...(exactVerifiedSource ? { lastSyncError: null } : {}),
          },
        }),
      );
    }
    if (exactVerifiedSource) activatedNames.push(seed.name);
  }

  await db.$transaction([...companyUpdates, ...sourceUpdates]);
  process.stdout.write(
    `Registry seed complete: ${created.count} new companies; ${companyRegistrySeeds.length} unique targets; activated verified sources: ${activatedNames.join(", ") || "none"}.\n`,
  );
}

main().finally(() => db.$disconnect());
