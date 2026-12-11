import { afterEach, describe, expect, it, vi } from "vitest";
import {
  WorkdayConnector,
  indiaFacet,
  parsePostedOn,
  placeOf,
} from "./workday";

const company = (boardId: string) => ({
  id: "1",
  name: "Adobe",
  source: "workday" as const,
  boardId,
  active: true,
  isProductCompany: true,
  classificationVerified: true,
});
afterEach(() => vi.unstubAllGlobals());

describe("parsePostedOn", () => {
  const now = new Date("2026-12-11T15:30:00Z");
  it("turns Workday's wording into a day", () => {
    expect(parsePostedOn("Posted Today", now)?.toISOString()).toBe(
      "2026-12-11T00:00:00.000Z",
    );
    expect(parsePostedOn("Posted Yesterday", now)?.toISOString()).toBe(
      "2026-12-10T00:00:00.000Z",
    );
    expect(parsePostedOn("Posted 14 Days Ago", now)?.toISOString()).toBe(
      "2026-11-27T00:00:00.000Z",
    );
  });
  it("gives no date when Workday is vague", () => {
    expect(parsePostedOn("Posted 30+ Days Ago", now)).toBeNull();
    expect(parsePostedOn(undefined, now)).toBeNull();
  });
});

describe("placeOf", () => {
  it("uses the text, or the link when the text only counts places", () => {
    expect(placeOf("Pune", "/job/x/y")).toEqual(["Pune"]);
    expect(
      placeOf("5 Locations", "/job/India---Hyderabad/Data-Engineer_R1"),
    ).toEqual(["India - Hyderabad"]);
    expect(placeOf("", "/job")).toEqual([]);
  });
});

describe("WorkdayConnector", () => {
  it("finds the India country filter in a facet list", () => {
    const facets = [
      {
        facetParameter: "jobFamilyGroup",
        descriptor: "Job Category",
        values: [{ descriptor: "India", id: "no" }],
      },
      {
        facetParameter: "CF_Country_X",
        descriptor: "Country",
        values: [
          { descriptor: "Ireland", id: "a" },
          { descriptor: "India", id: "b" },
        ],
      },
    ];
    expect(indiaFacet(facets)).toEqual({ parameter: "CF_Country_X", id: "b" });
    expect(
      indiaFacet([{ facetParameter: "x", descriptor: "Country", values: [] }]),
    ).toBeNull();
    expect(indiaFacet(undefined)).toBeNull();
  });
  it("applies the country filter when the site has one", async () => {
    const bodies: any[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: string, init?: RequestInit) => {
        const b = JSON.parse(String(init?.body));
        bodies.push(b);
        return new Response(
          JSON.stringify(
            b.limit === 1
              ? {
                  facets: [
                    {
                      facetParameter: "Country",
                      descriptor: "Country",
                      values: [{ descriptor: "India", id: "i1" }],
                    },
                  ],
                }
              : { total: 0, jobPostings: [] },
          ),
        );
      }),
    );
    await new WorkdayConnector().fetch(company("a|wd1|s"));
    expect(bodies[1]).toMatchObject({
      searchText: "",
      appliedFacets: { Country: ["i1"] },
    });
  });
  it("lists India jobs and reads their descriptions", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? new Response(
            JSON.stringify({
              total: 1,
              jobPostings: [
                {
                  title: "Data Engineer",
                  externalPath: "/job/Pune/Data-Engineer_R1",
                  locationsText: "Pune",
                  postedOn: "Posted Today",
                  bulletFields: ["R1"],
                },
              ],
            }),
          )
        : new Response(
            JSON.stringify({
              jobPostingInfo: {
                jobDescription: "<p>3-5 years of Python &amp; SQL</p>",
              },
            }),
          ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const jobs = await new WorkdayConnector().fetch(
      company("adobe|wd5|external_experienced"),
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      sourceId: "R1",
      title: "Data Engineer",
      description: "3-5 years of Python & SQL",
      minExperience: 3,
      maxExperience: 5,
      locations: ["Pune"],
      url: "https://adobe.wd5.myworkdayjobs.com/external_experienced/job/Pune/Data-Engineer_R1",
    });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://adobe.wd5.myworkdayjobs.com/wday/cxs/adobe/external_experienced/jobs",
    );
  });
  it("keeps the job with its title when the description call fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: string, init?: RequestInit) =>
        init?.method === "POST"
          ? new Response(
              JSON.stringify({
                total: 1,
                jobPostings: [
                  {
                    title: "SRE",
                    externalPath: "/job/x_R2",
                    locationsText: "Remote India",
                  },
                ],
              }),
            )
          : new Response("", { status: 500 }),
      ),
    );
    const jobs = await new WorkdayConnector().fetch(company("adobe|wd5|site"));
    expect(jobs[0]).toMatchObject({
      sourceId: "/job/x_R2",
      description: "SRE",
      workMode: "Remote",
    });
  });
  it("rejects a malformed board and a failing list call", async () => {
    await expect(
      new WorkdayConnector().fetch(company("adobe")),
    ).rejects.toThrow("tenant|wdN|site");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 429 })),
    );
    await expect(
      new WorkdayConnector().fetch(company("a|wd1|s")),
    ).rejects.toThrow("429");
  });
});
