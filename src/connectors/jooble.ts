import {
  parseExperienceRange,
  parseSourceDate,
  type CompanyConfig,
  type JobConnector,
  type NormalizedJob,
} from "./types";

// Jooble lists India jobs for employers that publish no feed of their own (TCS, Cognizant, Infosys ...).
// boardId is the employer name, with other spellings after a "|" ("HCLTech|HCL Technologies").
// Needs a free India key in JOOBLE_API_KEY, requested at in.jooble.org/api/about. India keys only work on the in.jooble.org host.
// shortcut: the free key allows 100 requests a day, so each employer is fetched at most every 12 hours (kept in memory, so a restart refetches); move the timestamp to the database if restarts get frequent.
const pages = 3;
const minGapMs = 12 * 60 * 60 * 1000;
const lastFetch = new Map<string, number>();

export class JoobleConnector implements JobConnector {
  readonly source = "jooble" as const;
  async fetch(
    c: CompanyConfig,
    signal?: AbortSignal,
  ): Promise<NormalizedJob[]> {
    const key = process.env.JOOBLE_API_KEY;
    if (!key) throw new Error("JOOBLE_API_KEY is not set.");
    if (!c.boardId) throw new Error(`Employer name missing for ${c.name}`);
    // An empty result closes nothing, so skipping a sync is safe.
    if (Date.now() - (lastFetch.get(c.boardId) ?? 0) < minGapMs) return [];
    lastFetch.set(c.boardId, Date.now());

    try {
      const names = c.boardId.split("|").map((n) => n.trim().toLowerCase());
      const jobs: NormalizedJob[] = [];
      for (let page = 1; page <= pages; page++) {
        const res = await fetch(`https://in.jooble.org/api/${key}`, {
          method: "POST",
          signal,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            keywords: c.boardId.split("|")[0],
            location: "India",
            companysearch: true,
            page,
          }),
        });
        if (!res.ok) {
          throw new Error(`Source returned HTTP ${res.status}`);
        }
        const results: any[] = (await res.json()).jobs ?? [];
        for (const j of results) {
          const employer = String(j.company ?? "").toLowerCase();
          if (!names.some((name) => employer.includes(name))) continue;
          const description = String(j.snippet ?? "");
          jobs.push({
            sourceId: String(j.id),
            title: String(j.title).trim(),
            description,
            ...parseExperienceRange(`${j.title} ${description}`),
            url: String(j.link),
            locations: j.location ? [String(j.location)] : [],
            workMode: /remote/i.test(`${j.title} ${description}`)
              ? "Remote"
              : null,
            employmentType: j.type || null,
            postedAt: parseSourceDate(j.updated),
            source: this.source,
          });
        }
        if (!results.length) break;
      }
      return jobs;
    } catch (e) {
      // A failed fetch must not block the next try for 12 hours.
      lastFetch.delete(c.boardId);
      throw e;
    }
  }
}
