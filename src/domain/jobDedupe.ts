type Listing = {
  title: string;
  company: { name: string };
  locations: string[];
  minExperience: number | null;
};

// Companies often post one role several times (one posting per requisition). People should see it once.
// Same company, title, places and experience means the same job; the first one in the list wins, so
// callers sort first (best match or newest) and the best copy stays.
export function dedupeJobs<T extends { job: Listing }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter(({ job }) => {
    const key = [
      job.company.name,
      job.title.toLowerCase().replace(/\s+/g, " ").trim(),
      job.locations
        .map((l) => l.toLowerCase().trim())
        .sort()
        .join(","),
      job.minExperience ?? "",
    ].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
