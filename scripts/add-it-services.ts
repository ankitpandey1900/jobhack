import "dotenv/config";
import { PrismaClient } from "@prisma/client";

// Adds the big IT-services employers as companies. They stay inactive until run with --activate.
// These employers also need JOOBLE_API_KEY, otherwise their sync only records an error.
const activate = process.argv.includes("--activate");
const haveJooble = Boolean(process.env.JOOBLE_API_KEY);
// [shown name, board, website]. The board's first name is what Jooble is searched for (spelled as Jooble spells it);
// every name counts as this employer in the results.
const employers: [string, string, string][] = [
  ["Cognizant", "Cognizant", "cognizant.com"],
  ["Tata Consultancy Services", "TCS|Tata Consultancy Services", "tcs.com"],
  ["Infosys", "Infosys", "infosys.com"],
  ["Wipro", "Wipro", "wipro.com"],
  ["HCLTech", "HCLTech|HCL Technologies", "hcltech.com"],
  ["Tech Mahindra", "Tech Mahindra", "techmahindra.com"],
  ["Capgemini", "Capgemini", "capgemini.com"],
  [
    "LTIMindtree",
    "LTIMindtree|LTI Mindtree|Larsen & Toubro Infotech",
    "ltimindtree.com",
  ],
  ["Mphasis", "Mphasis", "mphasis.com"],
  ["Persistent Systems", "Persistent Systems", "persistent.com"],
  ["Coforge", "Coforge Limited|Coforge", "coforge.com"],
  ["Hexaware", "Hexaware", "hexaware.com"],
  ["Genpact", "Genpact", "genpact.com"],
];
const rows = employers.map(([name, boardId, site]) => ({
  name,
  boardId,
  website: `https://${site}`,
  on: activate && haveJooble,
}));
const db = new PrismaClient();
for (const r of rows) {
  const company = await db.company.upsert({
    where: { name: r.name },
    update: activate
      ? { active: r.on, website: r.website, businessModel: "Services" }
      : { website: r.website, businessModel: "Services" },
    create: {
      name: r.name,
      category: "IT services & consulting",
      businessModel: "Services",
      website: r.website,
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
