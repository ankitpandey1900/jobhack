import {
  getJson,
  parseExperienceRange,
  parseSourceDate,
  type CompanyConfig,
  type JobConnector,
  type NormalizedJob,
} from "./types";

// Adzuna aggregates India listings for employers that publish no feed of their own (TCS, Cognizant, Infosys ...).
// boardId is the employer name, with other spellings after a "|" ("HCLTech|HCL Technologies"). Needs free keys from developer.adzuna.com in ADZUNA_APP_ID and ADZUNA_APP_KEY.
// shortcut: Adzuna descriptions are short snippets and the cap below is 5 pages of 50 per employer; raise it if an employer has more tech openings.
const pages = 5;

export class AdzunaConnector implements JobConnector {
  readonly source = "adzuna" as const;
  async fetch(
    c: CompanyConfig,
    signal?: AbortSignal,
  ): Promise<NormalizedJob[]> {
    const id = process.env.ADZUNA_APP_ID;
    const key = process.env.ADZUNA_APP_KEY;
    if (!id || !key)
      throw new Error("ADZUNA_APP_ID and ADZUNA_APP_KEY are not set.");
    if (!c.boardId) throw new Error(`Employer name missing for ${c.name}`);
    const [search, ...others] = c.boardId.split("|");
    const wanted = [search, ...others].map((n) => n.trim().toLowerCase());
    const jobs: NormalizedJob[] = [];
    for (let page = 1; page <= pages; page++) {
      const query = new URLSearchParams({
        app_id: id,
        app_key: key,
        results_per_page: "50",
        what: search,
        sort_by: "date",
      });
      const data = await getJson(
        `https://api.adzuna.com/v1/api/jobs/in/search/${page}?${query}`,
        signal,
      );
      const results: any[] = data.results ?? [];
      for (const j of results) {
        // The search is full text, so keep only listings whose employer is this company.
        const employer = String(j.company?.display_name ?? "").toLowerCase();
        if (!wanted.some((name) => employer.includes(name))) continue;
        const description = String(j.description ?? "");
        jobs.push({
          sourceId: String(j.id),
          title: String(j.title).trim(),
          description,
          ...parseExperienceRange(`${j.title} ${description}`),
          url: String(j.redirect_url),
          locations: j.location?.display_name ? [j.location.display_name] : [],
          workMode: /remote/i.test(`${j.title} ${description}`)
            ? "Remote"
            : null,
          employmentType: j.contract_time ?? null,
          postedAt: parseSourceDate(j.created),
          source: this.source,
        });
      }
      if (results.length < 50) break;
    }
    return jobs;
  }
}
