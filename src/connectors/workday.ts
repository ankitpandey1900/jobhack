import {
  parseExperienceRange,
  type CompanyConfig,
  type JobConnector,
  type NormalizedJob,
} from "./types";

// Workday career sites answer the same public search call their own pages use.
// boardId is "tenant|wdN|site", for example "adobe|wd5|external_experienced".
// Only jobs mentioning India are asked for, one list call per 20 jobs.
// shortcut: descriptions are fetched for the first 80 jobs only (the sync gives a connector 20 seconds), the rest keep their title as the text; raise it if syncs stay fast.
const pageSize = 20;
const maxJobs = 400;
const detailLimit = 80;

const dayStart = (d: Date) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

// "Posted Today", "Posted 3 Days Ago". "Posted 30+ Days Ago" has no exact day.
export function parsePostedOn(text: unknown, now = new Date()): Date | null {
  const s = String(text ?? "").toLowerCase();
  const base = dayStart(now);
  if (s.includes("today")) return base;
  if (s.includes("yesterday")) return new Date(+base - 86400000);
  const m = s.match(/(\d+)\s*(\+?)\s*days?/);
  if (!m || m[2]) return null;
  return new Date(+base - Number(m[1]) * 86400000);
}

const indiaPlace =
  /india|bengaluru|bangalore|hyderabad|pune|mumbai|delhi|gurgaon|gurugram|noida|chennai|kolkata/i;

// The country filter's name differs per company, so find the facet called "...Country" that lists India.
export function indiaFacet(
  facets: any,
): { parameter: string; id: string } | null {
  for (const f of Array.isArray(facets) ? facets : []) {
    if (!/country/i.test(`${f?.facetParameter} ${f?.descriptor}`)) continue;
    const v = (f.values ?? []).find(
      (x: any) => x?.descriptor === "India" && x?.id,
    );
    if (v) return { parameter: String(f.facetParameter), id: String(v.id) };
  }
  return null;
}

// Postings in several places say "5 Locations"; the link's first path part holds a real one ("India---Hyderabad").
export function placeOf(
  locationsText: unknown,
  externalPath: string,
): string[] {
  const text = String(locationsText ?? "").trim();
  if (text && !/^\d+\s+locations?$/i.test(text)) return [text];
  const part = externalPath.split("/")[2];
  return part
    ? [
        decodeURIComponent(part)
          .split("---")
          .map((p) => p.replace(/-/g, " ").trim())
          .join(" - "),
      ]
    : [];
}

const stripHtml = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

export class WorkdayConnector implements JobConnector {
  readonly source = "workday" as const;
  async fetch(
    c: CompanyConfig,
    signal?: AbortSignal,
  ): Promise<NormalizedJob[]> {
    const [tenant, wd, site] = c.boardId.split("|").map((p) => p.trim());
    if (!tenant || !wd || !site)
      throw new Error(`Workday board for ${c.name} must be tenant|wdN|site`);
    const host = `https://${tenant}.${wd}.myworkdayjobs.com`;
    const api = `${host}/wday/cxs/${tenant}/${site}`;
    const headers = {
      "content-type": "application/json",
      accept: "application/json",
      "user-agent": "JobHack/0.1",
    };
    // Search text matches job descriptions too, so India jobs are picked with the site's own country filter.
    const facetRes = await fetch(`${api}/jobs`, {
      method: "POST",
      signal,
      headers,
      body: JSON.stringify({ limit: 1, offset: 0, searchText: "" }),
    });
    if (!facetRes.ok)
      throw new Error(`Source returned HTTP ${facetRes.status}`);
    const india = indiaFacet((await facetRes.json())?.facets);
    const postings: any[] = [];
    for (let offset = 0; offset < maxJobs; offset += pageSize) {
      const res = await fetch(`${api}/jobs`, {
        method: "POST",
        signal,
        headers,
        body: JSON.stringify({
          limit: pageSize,
          offset,
          searchText: india ? "" : "india",
          appliedFacets: india ? { [india.parameter]: [india.id] } : {},
        }),
      });
      if (!res.ok) throw new Error(`Source returned HTTP ${res.status}`);
      const body = await res.json();
      const list: any[] = body?.jobPostings ?? [];
      postings.push(
        ...(india
          ? list
          : list.filter((p) => indiaPlace.test(String(p.locationsText ?? "")))),
      );
      if (list.length < pageSize || offset + list.length >= (body?.total ?? 0))
        break;
    }
    const described = new Map<string, string>();
    let next = 0;
    const slice = postings.slice(0, detailLimit);
    await Promise.all(
      Array.from({ length: Math.min(8, slice.length) }, async () => {
        while (next < slice.length) {
          const p = slice[next++];
          try {
            const r = await fetch(`${api}${p.externalPath}`, {
              signal,
              headers,
            });
            if (!r.ok) continue;
            const html = (await r.json())?.jobPostingInfo?.jobDescription;
            if (html) described.set(p.externalPath, stripHtml(String(html)));
          } catch {
            // The list call already succeeded; this job keeps its title as text.
          }
        }
      }),
    );
    return postings
      .filter((p) => p?.title && p?.externalPath)
      .map((p) => {
        const description = described.get(p.externalPath) ?? String(p.title);
        return {
          sourceId: String(p.bulletFields?.[0] ?? p.externalPath),
          title: String(p.title).trim(),
          description,
          ...parseExperienceRange(`${p.title} ${description}`),
          url: `${host}/${site}${p.externalPath}`,
          locations: placeOf(p.locationsText, p.externalPath),
          workMode: /remote/i.test(`${p.title} ${p.locationsText}`)
            ? "Remote"
            : null,
          employmentType: null,
          postedAt: parsePostedOn(p.postedOn),
          source: this.source,
        };
      });
  }
}
