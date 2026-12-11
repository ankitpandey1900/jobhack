export type CompanyConfig = {
  id: string;
  name: string;
  source: "greenhouse" | "lever" | "ashby" | "smartrecruiters" | "jooble" | "workday" | "amazon";
  boardId: string;
  active: boolean;
  isProductCompany: boolean;
  classificationVerified: boolean;
};
export type NormalizedJob = {
  sourceId: string;
  title: string;
  description: string;
  url: string;
  postingUrl?: string;
  locations: string[];
  workMode: string | null;
  employmentType: string | null;
  postedAt: Date | null;
  minExperience?: number | null;
  maxExperience?: number | null;
  source: "greenhouse" | "lever" | "ashby" | "smartrecruiters" | "jooble" | "workday" | "amazon";
};
export interface JobConnector {
  readonly source: NormalizedJob["source"];
  fetch(
    company: CompanyConfig,
    signal?: AbortSignal,
    onInvalid?: () => void,
  ): Promise<NormalizedJob[]>;
}
export async function getJson(url: string, signal?: AbortSignal) {
  const response = await fetch(url, {
    signal,
    headers: {
      accept: "application/json",
      "user-agent": "JobHack/0.1",
    },
  });
  if (!response.ok) {
    const error = new Error(`Source returned HTTP ${response.status}`);
    Object.assign(error, { status: response.status });
    throw error;
  }
  try {
    return await response.json();
  } catch {
    throw new Error("Source returned invalid JSON.");
  }
}

export async function checkPublicJobUrl(url: string, signal?: AbortSignal) {
  let response = await fetch(url, {
    method: "HEAD",
    redirect: "follow",
    signal,
  });
  if (response.status === 403 || response.status === 405) {
    await response.body?.cancel().catch(() => undefined);
    response = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal,
    });
    await response.body?.cancel().catch(() => undefined);
  }
  return response;
}

export function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim())
    throw new Error(`Source response is missing required ${field}.`);
  return value.trim();
}

export function parseSourceDate(value: unknown): Date | null {
  if (value == null || value === "") return null;
  const date = new Date(value as string | number);
  if (!Number.isFinite(date.getTime())) return null;
  return date;
}

export function parseExperienceRange(text: string) {
  const range = text.match(
    /\b(\d{1,2})\s*(?:-|to)\s*(\d{1,2})\s*(?:years?|yrs?)\b/i,
  );
  if (range) {
    const minExperience = Number(range[1]);
    const maxExperience = Number(range[2]);
    if (maxExperience >= minExperience) return { minExperience, maxExperience };
  }
  const minimum = text.match(
    /\b(?:at least|minimum(?: of)?|minimum of|more than)?\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)\b/i,
  );
  if (minimum)
    return { minExperience: Number(minimum[1]), maxExperience: null };
  return { minExperience: null, maxExperience: null };
}

export function requireRecords(value: unknown, source: string): any[] {
  if (
    !Array.isArray(value) ||
    value.some((row) => !row || typeof row !== "object")
  )
    throw new Error(`${source} response has an invalid postings list.`);
  return value;
}
export function normalizeRecords<T>(
  records: any[],
  normalize: (record: any) => T,
  onInvalid: () => void = () => {},
): T[] {
  const output: T[] = [];
  for (const record of records) {
    try {
      output.push(normalize(record));
    } catch {
      onInvalid();
    }
  }
  return output;
}
export function dedupeJobs(jobs: NormalizedJob[]) {
  const seen = new Set<string>();
  return jobs.filter((job) => {
    const key = `${job.source}:${job.sourceId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function retryOperation<T>(
  operation: () => Promise<T>,
  retries = 2,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt < retries)
        await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
  throw lastError;
}
