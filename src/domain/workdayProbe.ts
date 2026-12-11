// Finds Workday career sites by guessing a company's tenant name. Slow on purpose: Workday blocks fast callers.
export type ProbeHit = {
  name: string;
  boardId: string;
  indiaJobs: number | null;
};
export type ProbeResult = {
  hits: ProbeHit[];
  misses: string[];
  stoppedEarly: boolean;
};

const hosts = ["wd5", "wd1", "wd3", "wd12", "wd103"];

export async function probeWorkday(
  companies: { name: string; tenants: string[] }[],
  options: {
    doFetch?: typeof fetch;
    sleep?: (ms: number) => Promise<void>;
    gapMs?: number;
    onProgress?: (result: ProbeResult) => void;
  } = {},
): Promise<ProbeResult> {
  const doFetch = options.doFetch ?? fetch;
  const sleep =
    options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const gapMs = options.gapMs ?? 2500;
  const result: ProbeResult = { hits: [], misses: [], stoppedEarly: false };
  let strikes = 0;

  // Two "too many requests" answers in a row mean this address is blocked: stop instead of making it worse.
  const get = async (url: string, init?: RequestInit) => {
    await sleep(gapMs);
    for (;;) {
      const res = await doFetch(url, {
        ...init,
        signal: AbortSignal.timeout(12000),
        headers: { "user-agent": "Mozilla/5.0", ...(init?.headers ?? {}) },
      }).catch(() => null);
      if (res?.status !== 429) {
        strikes = 0;
        return res;
      }
      if (++strikes >= 2) return "blocked" as const;
      await sleep(120_000);
    }
  };

  for (const company of companies) {
    let hit: ProbeHit | null = null;
    search: for (const tenant of company.tenants) {
      for (const wd of hosts) {
        const robots = await get(
          `https://${tenant}.${wd}.myworkdayjobs.com/robots.txt`,
        );
        if (robots === "blocked") {
          result.stoppedEarly = true;
          options.onProgress?.(result);
          return result;
        }
        const body = robots?.ok ? await robots.text() : "";
        const site = body.match(
          /Sitemap:\s*https:\/\/[^/]+\/([^/\s]+)\/siteMap\.xml/i,
        )?.[1];
        if (!site) continue;
        const list = await get(
          `https://${tenant}.${wd}.myworkdayjobs.com/wday/cxs/${tenant}/${site}/jobs`,
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              accept: "application/json",
            },
            body: JSON.stringify({ limit: 1, offset: 0, searchText: "india" }),
          },
        );
        if (list === "blocked") {
          result.stoppedEarly = true;
          options.onProgress?.(result);
          return result;
        }
        const json = list?.ok ? await list.json().catch(() => null) : null;
        hit = {
          name: company.name,
          boardId: `${tenant}|${wd}|${site}`,
          indiaJobs: typeof json?.total === "number" ? json.total : null,
        };
        break search;
      }
    }
    if (hit) result.hits.push(hit);
    else result.misses.push(company.name);
    options.onProgress?.(result);
  }
  return result;
}
