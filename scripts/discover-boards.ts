import "dotenv/config";
import { writeFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";

// Read-only: guesses public ATS board slugs for companies that have no verified source.
// A hit only means a board with that slug exists. A human must confirm it belongs to the
// company (via the official careers page) before using the verify-source action.
const probes: Record<string, (slug: string) => string> = {
  greenhouse: (s) => `https://boards-api.greenhouse.io/v1/boards/${s}/jobs`,
  lever: (s) => `https://api.lever.co/v0/postings/${s}?mode=json`,
  ashby: (s) => `https://api.ashbyhq.com/posting-api/job-board/${s}`,
  smartrecruiters: (s) =>
    `https://api.smartrecruiters.com/v1/companies/${s}/postings?limit=1`,
};

function slugs(name: string) {
  const base = name.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9 ]/g, "").trim();
  const words = base.split(/\s+/).filter(Boolean);
  return [...new Set([words.join(""), words.join("-"), words[0]])].filter(Boolean);
}

async function count(provider: string, body: any): Promise<number> {
  if (provider === "greenhouse") return body?.jobs?.length ?? 0;
  if (provider === "lever") return Array.isArray(body) ? body.length : 0;
  if (provider === "ashby") return body?.jobs?.length ?? 0;
  return body?.totalFound ?? 0;
}

async function probe(provider: string, slug: string) {
  try {
    const r = await fetch(probes[provider](slug), {
      signal: AbortSignal.timeout(8000),
      headers: { accept: "application/json", "user-agent": "JobHack/0.1" },
    });
    if (!r.ok) return 0;
    return count(provider, await r.json());
  } catch {
    return 0;
  }
}

const db = new PrismaClient();
const companies = await db.company.findMany({
  where: { NOT: { verificationStatus: "Verified" } },
  select: { name: true, careersUrl: true },
  orderBy: { priority: "desc" },
});
const hits: unknown[] = [];
for (const company of companies) {
  for (const slug of slugs(company.name)) {
    for (const provider of Object.keys(probes)) {
      const jobs = await probe(provider, slug);
      if (jobs > 0) {
        hits.push({ company: company.name, provider, boardId: slug, jobs, careersUrl: company.careersUrl });
        console.log(`${company.name}: ${provider}/${slug} (${jobs} postings)`);
      }
    }
  }
}
await writeFile("discovery-report.json", JSON.stringify(hits, null, 2));
console.log(`${hits.length} candidate boards for ${companies.length} companies. See discovery-report.json`);
await db.$disconnect();
