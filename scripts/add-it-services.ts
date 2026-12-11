import "dotenv/config";
import { PrismaClient } from "@prisma/client";

// Adds the big IT-services employers as companies. They stay inactive until run with --activate.
// Adzuna employers also need ADZUNA_APP_ID and ADZUNA_APP_KEY, otherwise their sync only records an error.
const activate = process.argv.includes("--activate");
const haveAdzuna = Boolean(
  process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY,
);
// The first name is what we search for; every name counts as this employer in Adzuna's results.
const employers = [
  "Cognizant",
  "Tata Consultancy Services|TCS",
  "Infosys",
  "Wipro",
  "HCLTech|HCL Technologies",
  "Tech Mahindra",
  "Capgemini",
  "LTIMindtree|LTI Mindtree|Larsen & Toubro Infotech",
  "Mphasis",
  "Persistent Systems",
  "Coforge",
  "Hexaware",
  "Genpact",
];
const rows = employers.map((boardId) => ({
  name: boardId.split("|")[0],
  boardId,
  on: activate && haveAdzuna,
}));
const db = new PrismaClient();
for (const r of rows) {
  const company = await db.company.upsert({
    where: { name: r.name },
    update: activate ? { active: r.on } : {},
    create: {
      name: r.name,
      category: "IT services & consulting",
      atsProvider: "adzuna",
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
    update: activate
      ? { boardId: r.boardId, active: r.on }
      : { boardId: r.boardId },
    create: {
      companyId: company.id,
      provider: "adzuna",
      boardId: r.boardId,
      active: r.on,
    },
  });
  console.log(`${r.name}: ${r.on ? "active" : "inactive"}`);
}
await db.$disconnect();
