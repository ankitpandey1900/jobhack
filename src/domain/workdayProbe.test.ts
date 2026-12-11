import { describe, expect, it } from "vitest";
import { probeWorkday } from "./workdayProbe";

const noWait = async () => undefined;
const robots = (site: string) =>
  new Response(`Sitemap: https://x.wd5.myworkdayjobs.com/${site}/siteMap.xml`);

describe("probeWorkday", () => {
  it("finds the site and counts India jobs, and records companies with no Workday site", async () => {
    const calls: string[] = [];
    const doFetch = (async (url: string) => {
      calls.push(String(url));
      if (
        String(url).includes("acme.wd5") &&
        String(url).endsWith("robots.txt")
      )
        return robots("Careers");
      if (String(url).includes("/jobs"))
        return new Response(JSON.stringify({ total: 12 }));
      return new Response("", { status: 404 });
    }) as typeof fetch;
    const r = await probeWorkday(
      [
        { name: "Acme", tenants: ["acme"] },
        { name: "Nope", tenants: ["nope"] },
      ],
      { doFetch, sleep: noWait },
    );
    expect(r.hits).toEqual([
      { name: "Acme", boardId: "acme|wd5|Careers", indiaJobs: 12 },
    ]);
    expect(r.misses).toEqual(["Nope"]);
    expect(r.stoppedEarly).toBe(false);
  });
  it("stops after two rate-limit answers in a row", async () => {
    let n = 0;
    const doFetch = (async () => (
      n++,
      new Response("", { status: 429 })
    )) as typeof fetch;
    const r = await probeWorkday(
      [
        { name: "A", tenants: ["a"] },
        { name: "B", tenants: ["b"] },
      ],
      { doFetch, sleep: noWait },
    );
    expect(r.stoppedEarly).toBe(true);
    expect(r.hits).toEqual([]);
    expect(n).toBe(2);
  });
});
