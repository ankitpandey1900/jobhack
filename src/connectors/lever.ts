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
export class LeverConnector implements JobConnector {
  readonly source = "lever" as const;
  async fetch(
    c: CompanyConfig,
    signal?: AbortSignal,
    onInvalid?: () => void,
  ): Promise<NormalizedJob[]> {
    if (!c.boardId)
      throw new Error(`Lever site identifier missing for ${c.name}`);
    const data = await getJson(
      `https://api.lever.co/v0/postings/${encodeURIComponent(c.boardId)}?mode=json`,
      signal,
    );
    return normalizeRecords(
      requireRecords(data, "Lever"),
      (j: any) => {
        const description = j.descriptionPlain ?? j.description ?? "";
        return {
          sourceId: requireString(j.id, "posting ID"),
          title: requireString(j.text, "posting title"),
          description,
          ...parseExperienceRange(description),
          url: requireString(j.hostedUrl, "posting URL"),
          locations: j.categories?.location ? [j.categories.location] : [],
          workMode: /remote/i.test(j.workplaceType ?? "")
            ? "Remote"
            : (j.workplaceType ?? null),
          employmentType: j.categories?.commitment ?? null,
          postedAt: parseSourceDate(j.createdAt),
          source: this.source,
        };
      },
      onInvalid,
    );
  }
}
