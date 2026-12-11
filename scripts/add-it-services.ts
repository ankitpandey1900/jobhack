import "dotenv/config";
import { PrismaClient } from "@prisma/client";

// Adds the big IT-services employers as companies. They stay inactive until run with --activate.
// These employers also need JOOBLE_API_KEY, otherwise their sync only records an error.
const activate = process.argv.includes("--activate");
const haveJooble = Boolean(process.env.JOOBLE_API_KEY);
// [shown name, board]. The board's first name is what Jooble is searched for (spelled as Jooble spells it);
// every name counts as this employer in the results.
const employers: [string, string][] = [
  ["Cognizant", "Cognizant"],
  ["Tata Consultancy Services", "TCS|Tata Consultancy Services"],
  ["Infosys", "Infosys"],
  ["Wipro", "Wipro"],
  ["HCLTech", "HCLTech|HCL Technologies"],
  ["Tech Mahindra", "Tech Mahindra"],
  ["Capgemini", "Capgemini"],
  ["LTIMindtree", "LTIMindtree|LTI Mindtree|Larsen & Toubro Infotech"],
  ["Mphasis", "Mphasis"],
  ["Persistent Systems", "Persistent Systems"],
  ["Coforge", "Coforge Limited|Coforge"],
  ["Hexaware", "Hexaware"],
  ["Genpact", "Genpact"],
];
const rows = employers.map(([name, boardId]) => ({
  name,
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
      verifiedAt: new Date(),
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
