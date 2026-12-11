import {
  getJson,
  parseExperienceRange,
  parseSourceDate,
  type CompanyConfig,
  type JobConnector,
  type NormalizedJob,
} from "./types";

// Amazon's own career site answers a public search call. boardId is the country code, "IND" for India.
// Only technical job categories are asked for, newest first.
// shortcut: stops at 500 jobs (the sync gives a connector 20 seconds); the sync closes older ones only after a month, like Jooble.
const categories = [
  "software-development",
  "machine-learning-science",
  "data-science",
  "solutions-architect",
  "systems-quality-security-engineering",
  "business-intelligence",
  "project-program-product-management-technical",
  "hardware-development",
];
const pageSize = 100;
const maxJobs = 500;

const text = (html: unknown) =>
  String(html ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

export class AmazonConnector implements JobConnector {
  readonly source = "amazon" as const;
  async fetch(
    c: CompanyConfig,
    signal?: AbortSignal,
  ): Promise<NormalizedJob[]> {
    const country = c.boardId.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(country))
      throw new Error(`Amazon board for ${c.name} must be a country code`);
    const jobs: NormalizedJob[] = [];
    for (let offset = 0; offset < maxJobs; offset += pageSize) {
      const params = new URLSearchParams({
        result_limit: String(pageSize),
        offset: String(offset),
        sort: "recent",
      });
      params.append("normalized_country_code[]", country);
      for (const cat of categories) params.append("category[]", cat);
      const body = await getJson(
        `https://www.amazon.jobs/en/search.json?${params}`,
        signal,
      );
      const list: any[] = body?.jobs ?? [];
      for (const j of list) {
        if (!j?.id_icims || !j?.title || !j?.job_path) continue;
        const description = text(
          `${j.description ?? ""} ${j.basic_qualifications ?? ""} ${j.preferred_qualifications ?? ""}`,
        );
        jobs.push({
          sourceId: String(j.id_icims),
          title: String(j.title).trim(),
          description,
          ...parseExperienceRange(`${j.title} ${description}`),
          url: `https://www.amazon.jobs${j.job_path}`,
          locations: j.normalized_location
            ? [String(j.normalized_location)]
            : j.location
              ? [String(j.location)]
              : [],
          workMode: /remote/i.test(`${j.title} ${j.location}`)
            ? "Remote"
            : null,
          employmentType: j.job_schedule_type || null,
          postedAt: parseSourceDate(j.posted_date),
          source: this.source,
        });
      }
      if (list.length < pageSize || jobs.length >= (body?.hits ?? 0)) break;
    }
    return jobs;
  }
}
