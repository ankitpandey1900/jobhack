import { afterEach, describe, expect, it, vi } from "vitest";
import { WorkdayConnector } from "./workday";

const company = {
  id: "c",
  name: "Synthetic Workday Fixture",
  source: "workday" as const,
  boardId: "host.wd1|tenant|Site",
  active: false,
  isProductCompany: false,
  classificationVerified: false,
};
const json = (body: unknown) => new Response(JSON.stringify(body));

describe("Workday connector with synthetic payloads", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("filters to India, keeps tech titles and reads details", async () => {
    const calls: any[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: any) => {
        if (init?.method === "POST") {
          const body = JSON.parse(init.body);
          calls.push(body);
          if (body.limit === 1)
            return json({
              facets: [
                {
                  facetParameter: "locationMainGroup",
                  values: [
                    {
                      facetParameter: "locationCountry",
                      values: [{ descriptor: "India", id: "IN" }],
                    },
                  ],
                },
              ],
            });
          return json({
            jobPostings: [
              { title: "Senior Software Engineer", externalPath: "/job/a" },
              { title: "Sales Account Executive", externalPath: "/job/b" },
            ],
          });
        }
        return json({
          jobPostingInfo: {
            jobReqId: "R1",
            title: "Senior Software Engineer",
            jobDescription: "<p>5-8 years of Java</p>",
            location: "Bengaluru",
            externalUrl: "https://x/job/a",
            startDate: "2026-12-01",
            timeType: "Full time",
          },
        });
      }),
    );
    const jobs = await new WorkdayConnector().fetch(company);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      sourceId: "R1",
      locations: ["Bengaluru"],
      minExperience: 5,
      maxExperience: 8,
      source: "workday",
    });
    expect(
      calls.some((b) => b.appliedFacets?.locationCountry?.[0] === "IN"),
    ).toBe(true);
  });

  it("fails clearly when the tenant has no India location", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ facets: [] })),
    );
    await expect(new WorkdayConnector().fetch(company)).rejects.toThrow(
      /India/,
    );
  });
});
