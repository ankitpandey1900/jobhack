import { isTechTitle } from "../domain/techRoles";
import {
  parseExperienceRange,
  parseSourceDate,
  type CompanyConfig,
  type JobConnector,
  type NormalizedJob,
} from "./types";

// boardId is "host|tenant|site", for example "accenture.wd103|accenture|AccentureCareers".
// shortcut: Workday returns at most 2000 results per query and 20 per page, so a few tech keywords with a page cap stand in for a full crawl; raise the caps or add keywords if a company needs more.
const keywords = [
  "software engineer",
  "developer",
  "data engineer",
  "data scientist",
  "machine learning",
  "devops",
  "cloud",
  "full stack",
  "java",
  "python",
  "qa automation",
  "product manager",
];
const pagesPerKeyword = 5;
const maxDetails = 600;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Workday answers 429 when asked too fast, so pace requests and back off on 429.
async function request(url: string, init: RequestInit, signal?: AbortSignal) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      ...init,
      signal,
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": "JobHack/0.1",
      },
    });
    if (res.status === 429 && attempt < 5) {
      await res.body?.cancel().catch(() => undefined);
      await sleep(2000 * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`Source returned HTTP ${res.status}`);
    await sleep(150);
    return res.json();
  }
}
const post = (url: string, body: unknown, signal?: AbortSignal) =>
  request(url, { method: "POST", body: JSON.stringify(body) }, signal);

export class WorkdayConnector implements JobConnector {
  readonly source = "workday" as const;
  async fetch(
    c: CompanyConfig,
    signal?: AbortSignal,
    onInvalid?: () => void,
  ): Promise<NormalizedJob[]> {
    const [host, tenant, site] = c.boardId.split("|");
    if (!host || !tenant || !site)
      throw new Error(`Workday board must be host|tenant|site for ${c.name}`);
    const base = `https://${host}.myworkdayjobs.com/wday/cxs/${tenant}/${site}`;
    const listUrl = `${base}/jobs`;

    // India's facet id differs per tenant, so read it from the first response.
    const first = await post(
      listUrl,
      { limit: 1, offset: 0, searchText: "", appliedFacets: {} },
      signal,
    );
    const country = (first.facets ?? [])
      .find((f: any) => f.facetParameter === "locationMainGroup")
      ?.values?.find((g: any) => g.facetParameter === "locationCountry")
      ?.values?.find((v: any) => v.descriptor === "India")?.id;
    if (!country) throw new Error(`${c.name} has no India location on Workday`);

    const found = new Map<string, { title: string; path: string }>();
    for (const searchText of keywords) {
      for (let page = 0; page < pagesPerKeyword; page++) {
        const data = await post(
          listUrl,
          {
            limit: 20,
            offset: page * 20,
            searchText,
            appliedFacets: { locationCountry: [country] },
          },
          signal,
        );
        const postings: any[] = data.jobPostings ?? [];
        for (const p of postings)
          if (p.externalPath && p.title && isTechTitle(p.title))
            found.set(p.externalPath, { title: p.title, path: p.externalPath });
        if (postings.length < 20) break;
      }
    }

    const jobs: NormalizedJob[] = [];
    const queue = [...found.values()].slice(0, maxDetails);
    const worker = async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        try {
          const detail = await request(`${base}${item.path}`, {}, signal);
          const i = detail.jobPostingInfo;
          const description: string = i.jobDescription ?? "";
          const locations = [
            i.location,
            ...(i.additionalLocations ?? []),
          ].filter((l): l is string => typeof l === "string" && l.length > 0);
          jobs.push({
            sourceId: String(i.jobReqId ?? i.id),
            title: i.title ?? item.title,
            description,
            ...parseExperienceRange(description),
            url: i.externalUrl,
            locations,
            workMode: /remote/i.test(i.remoteType ?? "") ? "Remote" : null,
            employmentType: i.timeType ?? null,
            postedAt: parseSourceDate(i.startDate),
            source: this.source,
          });
        } catch {
          onInvalid?.();
        }
      }
    };
    await Promise.all(Array.from({ length: 3 }, worker));
    return jobs;
  }
}
