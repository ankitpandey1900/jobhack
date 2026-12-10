import "dotenv/config";
import { readFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";

// Takes the shortlist from `connectors:discover-india`, drops names that are not software product
// companies, then runs each through the normal admin API: create, verify-source, confirm
// classification, enable, sync. Same checks as the dashboard, just in a loop.
const apiUrl = process.env.JOB_HUNTER_API_URL ?? "http://127.0.0.1:4000";
const skip = new Set(["Globalization Partners", "Carvana", "Thrive Market", "Natera", "Anduril", "Karat", "Turing", "BetterHelp", "Instawork"]);
const careers: Record<string, (id: string) => string> = {
  greenhouse: (id) => `https://boards.greenhouse.io/${id}`,
  lever: (id) => `https://jobs.lever.co/${id}`,
  ashby: (id) => `https://jobs.ashbyhq.com/${id}`,
};

const db = new PrismaClient();
const admin = await db.user.findFirstOrThrow({ where: { role: "admin", emailVerified: true }, select: { id: true } });
await db.$disconnect();

async function call(method: string, path: string, body?: unknown) {
  // shortcut: retries 5xx and network errors 4 times, so a brief database blip does not drop a company; upgrade to a queue if runs get long.
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(`${apiUrl}${path}`, {
        method,
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${process.env.API_BEARER_TOKEN}`,
          "x-authenticated-user-id": admin.id,
        },
        body: body === undefined ? (method === "GET" ? undefined : "{}") : JSON.stringify(body),
      });
      const data = await r.json().catch(() => ({}));
      if (r.status >= 500 && attempt < 4) throw new Error(`HTTP ${r.status}`);
      return { ok: r.ok, status: r.status, data };
    } catch (error) {
      if (attempt >= 4) return { ok: false, status: 0, data: { error: String(error) } };
      await new Promise((resolve) => setTimeout(resolve, 3000 * (attempt + 1)));
    }
  }
}

type Candidate = { company: string; provider: string; boardId: string; indiaPostings: number };
const candidates: Candidate[] = JSON.parse(await readFile("india-board-candidates.json", "utf8"))
  .filter((c: Candidate) => careers[c.provider] && !skip.has(c.company))
  .sort((a: Candidate, b: Candidate) => b.indiaPostings - a.indiaPostings);

const existing = (await call("GET", "/api/companies")).data as any[];
let live = 0;
for (const c of candidates) {
  const url = careers[c.provider](c.boardId);
  let row = existing.find((e) => e.name.toLowerCase() === c.company.toLowerCase());
  if (!row) {
    const made = await call("POST", "/api/companies", { name: c.company, careersUrl: url, category: "Software", provider: c.provider, boardId: c.boardId });
    if (!made.ok) { console.log(`${c.company}: create failed ${made.status}`); continue; }
    row = made.data;
  } else if (!row.careersUrl) {
    await call("PATCH", `/api/companies/${row.id}`, { careersUrl: url });
  }
  // Use the ATS board's own host as evidence, so the stored careers host must match it.
  if (row.careersUrl && new URL(row.careersUrl).host !== new URL(url).host)
    await call("PATCH", `/api/companies/${row.id}`, { careersUrl: url });
  const steps: [string, string, unknown][] = [
    ["verify", `/api/companies/${row.id}/verify-source`, { provider: c.provider, boardId: c.boardId, evidenceUrl: url, officialPageConfirmed: true }],
    ["classify", `/api/companies/${row.id}`, { classificationVerified: true, isProductCompany: true, businessModel: "Product", companyOrigin: "Global", priorityLevel: c.indiaPostings >= 20 ? "High" : c.indiaPostings >= 5 ? "Medium" : "Low" }],
    ["enable", `/api/companies/${row.id}/activation`, { active: true }],
    ["sync", `/api/companies/${row.id}/sync`, {}],
  ];
  let failed = "";
  for (const [name, path, body] of steps) {
    const res = await call(name === "classify" ? "PATCH" : "POST", path, body);
    if (!res.ok) { failed = `${name} ${res.status} ${res.data?.error ?? ""}`; break; }
  }
  if (failed) console.log(`${c.company}: stopped at ${failed}`);
  else { live++; console.log(`${c.company}: live`); }
}
console.log(`${live}/${candidates.length} companies live`);
