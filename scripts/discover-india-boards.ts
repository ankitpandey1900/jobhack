import { writeFile } from "node:fs/promises";

// Read-only. Takes the MIT-licensed board list from github.com/ConorsCode/open-jobs-data and keeps
// boards that currently have postings located in India. Output is a shortlist for a human to review
// and then run through the normal verify-source action; nothing is written to the database.
const source =
  "https://raw.githubusercontent.com/ConorsCode/open-jobs-data/main/companies.json";
type Entry = { name: string; platform: string; slug: string };
const urls: Record<string, (slug: string) => string> = {
  greenhouse: (s) => `https://boards-api.greenhouse.io/v1/boards/${s}/jobs`,
  lever: (s) => `https://api.lever.co/v0/postings/${s}?mode=json`,
  ashby: (s) => `https://api.ashbyhq.com/posting-api/job-board/${s}`,
};
const locations = (platform: string, body: any): string[] =>
  platform === "greenhouse"
    ? (body?.jobs ?? []).map((j: any) => j.location?.name ?? "")
    : platform === "lever"
      ? (Array.isArray(body) ? body : []).map((j: any) => j.categories?.location ?? "")
      : (body?.jobs ?? []).map((j: any) => j.location ?? "");

const entries: Entry[] = await (await fetch(source)).json();
const todo = entries.filter((e) => urls[e.platform]);
const hits: unknown[] = [];
let index = 0;
async function worker() {
  while (index < todo.length) {
    const e = todo[index++];
    try {
      const r = await fetch(urls[e.platform](e.slug), {
        signal: AbortSignal.timeout(10000),
        headers: { accept: "application/json", "user-agent": "JobHack/0.1" },
      });
      if (!r.ok) continue;
      const all = locations(e.platform, await r.json());
      const india = all.filter((l) => /india|bengaluru|bangalore|mumbai|hyderabad|pune|gurugram|gurgaon|delhi|noida|chennai/i.test(l));
      if (india.length) {
        hits.push({ company: e.name, provider: e.platform, boardId: e.slug, indiaPostings: india.length, totalPostings: all.length });
        console.log(`${e.name}: ${e.platform}/${e.slug} ${india.length}/${all.length} in India`);
      }
    } catch {
      /* skip unreachable boards */
    }
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
(hits as any[]).sort((a, b) => b.indiaPostings - a.indiaPostings);
await writeFile("india-board-candidates.json", JSON.stringify(hits, null, 2));
console.log(`${hits.length} boards with India postings out of ${todo.length}. See india-board-candidates.json`);
