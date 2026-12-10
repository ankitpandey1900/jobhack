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

type SmartRecruitersPage = {
  content?: unknown;
  totalFound?: number;
  limit?: number;
};

export class SmartRecruitersConnector implements JobConnector {
  readonly source = "smartrecruiters" as const;

  async fetch(
    company: CompanyConfig,
    signal?: AbortSignal,
    onInvalid?: () => void,
  ): Promise<NormalizedJob[]> {
    if (!company.boardId.trim())
      throw new Error(
        `SmartRecruiters company identifier missing for ${company.name}`,
      );

    const pageSize = 100;
    const maximumRecords = 2000;
    const records: any[] = [];
    let offset = 0;
    let totalFound = 0;

    do {
      const page = (await getJson(
        `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company.boardId)}/postings?limit=${pageSize}&offset=${offset}`,
        signal,
      )) as SmartRecruitersPage;
      const pageRecords = requireRecords(page?.content, "SmartRecruiters");
      totalFound = Number.isFinite(page.totalFound)
        ? Number(page.totalFound)
        : pageRecords.length;
      records.push(...pageRecords);
      if (pageRecords.length === 0) break;
      offset += pageRecords.length;
    } while (offset < totalFound && offset < maximumRecords);

    // The public list endpoint omits job-ad text on some postings. Hydrate only
    // those records, with bounded concurrency, using the documented detail API.
    const hydratedRecords = [...records];
    let nextRecord = 0;
    const workerCount = Math.min(5, records.length);
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (nextRecord < records.length) {
          const index = nextRecord++;
          const posting = records[index];
          if (typeof posting.id !== "string" || !posting.id.trim()) continue;
          const currentDescription =
            posting.jobAd?.sections?.jobDescription?.text ??
            posting.jobAd?.sections?.jobDescription?.textContent;
          if (
            typeof currentDescription === "string" &&
            currentDescription.trim()
          )
            continue;
          try {
            const detail = await getJson(
              `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company.boardId)}/postings/${encodeURIComponent(String(posting.id))}`,
              signal,
            );
            hydratedRecords[index] = { ...posting, ...detail };
          } catch {
            // Keep valid list metadata when the optional detail request fails.
          }
        }
      }),
    );

    return normalizeRecords(
      hydratedRecords,
      (posting: any) => {
        const id = requireString(posting.id, "posting ID");
        const companyId = requireString(
          posting.company?.identifier ?? company.boardId,
          "company identifier",
        );
        const location = posting.location ?? {};
        const places = [
          location.city,
          location.region,
          location.country,
        ].filter((value) => typeof value === "string" && value.trim());
        const locationText = location.fullLocation || places.join(", ");
        const postingPageUrl = requireString(
          posting.postingUrl ??
            `https://jobs.smartrecruiters.com/${encodeURIComponent(companyId)}/${encodeURIComponent(id)}`,
          "posting URL",
        );
        const jobUrl = requireString(
          posting.applyUrl ?? postingPageUrl,
          "application URL",
        );
        const description =
          posting.jobAd?.sections?.jobDescription?.text ??
          posting.jobAd?.sections?.jobDescription?.textContent ??
          "";

        return {
          sourceId: id,
          title: requireString(posting.name, "job title"),
          description: typeof description === "string" ? description : "",
          ...parseExperienceRange(
            typeof description === "string" ? description : "",
          ),
          url: jobUrl,
          postingUrl: postingPageUrl,
          locations: locationText ? [String(locationText)] : [],
          workMode: location.remote
            ? "Remote"
            : location.hybrid
              ? "Hybrid"
              : null,
          employmentType:
            typeof posting.typeOfEmployment?.label === "string"
              ? posting.typeOfEmployment.label
              : null,
          postedAt: parseSourceDate(posting.releasedDate),
          source: this.source,
        };
      },
      onInvalid,
    );
  }
}
