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
export class GreenhouseConnector implements JobConnector {
  readonly source = "greenhouse" as const;
  async fetch(
    c: CompanyConfig,
    signal?: AbortSignal,
    onInvalid?: () => void,
  ): Promise<NormalizedJob[]> {
    if (!c.boardId)
      throw new Error(`Greenhouse board identifier missing for ${c.name}`);
    const data = await getJson(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(c.boardId)}/jobs?content=true`,
      signal,
    );
    const records = requireRecords(data?.jobs, "Greenhouse");
    return normalizeRecords(
      records,
      (j: any) => {
        const description = typeof j.content === "string" ? j.content : "";
        return {
          sourceId: requireString(j.id == null ? "" : String(j.id), "job ID"),
          title: requireString(j.title, "job title"),
          description,
          ...parseExperienceRange(description),
          url: requireString(j.absolute_url, "job URL"),
          locations:
            typeof j.location?.name === "string" ? [j.location.name] : [],
          workMode: /remote/i.test(j.location?.name ?? "") ? "Remote" : null,
          employmentType: null,
          // `updated_at` is not a posting date; only retain a source publication date.
          postedAt: parseSourceDate(j.first_published_at ?? j.first_published),
          source: this.source,
        };
      },
      onInvalid,
    );
  }
}
