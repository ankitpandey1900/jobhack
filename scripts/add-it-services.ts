import "dotenv/config";
import { PrismaClient } from "@prisma/client";

// Adds the big IT-services employers as companies. They stay inactive until run with --activate.
// These employers also need JOOBLE_API_KEY, otherwise their sync only records an error.
const activate = process.argv.includes("--activate");
const haveJooble = Boolean(process.env.JOOBLE_API_KEY);
// The first name is what we search for; every name counts as this employer in Jooble's results.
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
  on: activate && haveJooble,
}));
const db = new PrismaClient();
for (const r of rows) {
  const company = await db.company.upsert({
    where: { name: r.name },
    update: activate ? { active: r.on } : {},
    create: {
      name: r.name,
      category: "IT services & consulting",
      atsProvider: "jooble",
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
      provider: "jooble",
      boardId: r.boardId,
      active: r.on,
    },
  });
  console.log(`${r.name}: ${r.on ? "active" : "inactive"}`);
}
await db.$disconnect();
