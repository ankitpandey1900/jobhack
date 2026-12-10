import {
  getJson,
  normalizeRecords,
  parseSourceDate,
  parseExperienceRange,
  requireRecords,
  requireString,
  type CompanyConfig,
  type JobConnector,
  type NormalizedJob,
} from "./types";
export class AshbyConnector implements JobConnector {
  readonly source = "ashby" as const;
  async fetch(
    c: CompanyConfig,
    signal?: AbortSignal,
    onInvalid?: () => void,
  ): Promise<NormalizedJob[]> {
    if (!c.boardId)
      throw new Error(`Ashby board identifier missing for ${c.name}`);
    const data = await getJson(
      `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(c.boardId)}?includeCompensation=false`,
      signal,
    );
    return normalizeRecords(
      requireRecords(data?.jobs, "Ashby"),
      (j: any) => {
        const description = j.descriptionPlain ?? j.descriptionHtml ?? "";
        return {
          sourceId: requireString(j.id, "job ID"),
          title: requireString(j.title, "job title"),
          description,
          ...parseExperienceRange(description),
          url: requireString(j.jobUrl, "job URL"),
          locations: j.location ? [j.location] : [],
          workMode: j.workplaceType ?? null,
          employmentType: j.employmentType ?? null,
          postedAt: parseSourceDate(j.publishedAt),
          source: this.source,
        };
      },
      onInvalid,
    );
  }
}
