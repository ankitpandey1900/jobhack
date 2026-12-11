import "dotenv/config";
import { PrismaClient } from "@prisma/client";

// Adds the big IT-services employers as companies. They stay inactive until run with --activate.
// Adzuna employers also need ADZUNA_APP_ID and ADZUNA_APP_KEY, otherwise their sync only records an error.
const activate = process.argv.includes("--activate");
const haveAdzuna = Boolean(
  process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY,
);
const adzuna = [
  "Cognizant",
  "Tata Consultancy Services",
  "Infosys",
  "Wipro",
  "HCLTech",
  "Tech Mahindra",
  "Capgemini",
  "LTIMindtree",
  "Mphasis",
  "Persistent Systems",
  "Coforge",
  "Hexaware",
  "Genpact",
];
const rows = [
  {
    name: "Accenture",
    provider: "workday",
    boardId: "accenture.wd103|accenture|AccentureCareers",
    on: activate,
  },
  ...adzuna.map((name) => ({
    name,
    provider: "adzuna",
    boardId: name,
    on: activate && haveAdzuna,
  })),
];
const db = new PrismaClient();
for (const r of rows) {
  const company = await db.company.upsert({
    where: { name: r.name },
    update: { active: r.on },
    create: {
      name: r.name,
      category: "IT services & consulting",
      atsProvider: r.provider,
      verificationStatus: "Verified",
      verificationNotes:
        "IT-services employer added by request. isProductCompany only marks it as eligible for the feed.",
      classificationVerified: true,
      isProductCompany: true,
      active: r.on,
    },
  });
  await db.jobSource.upsert({
    where: { companyId: company.id },
    update: { provider: r.provider, boardId: r.boardId, active: r.on },
    create: {
      companyId: company.id,
      provider: r.provider,
      boardId: r.boardId,
      active: r.on,
    },
  });
  console.log(`${r.name}: ${r.on ? "active" : "inactive"}`);
}
await db.$disconnect();
