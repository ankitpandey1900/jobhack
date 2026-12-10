import { afterEach, describe, expect, it, vi } from "vitest";
import { SmartRecruitersConnector } from "./smartrecruiters";

const company = {
  id: "synthetic-company",
  name: "Synthetic SmartRecruiters Fixture",
  source: "smartrecruiters" as const,
  boardId: "synthetic-board",
  active: false,
  isProductCompany: false,
  classificationVerified: false,
};

describe("SmartRecruiters connector with synthetic payloads", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("normalizes a public posting and counts invalid fixture records", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              offset: 0,
              limit: 100,
              totalFound: 2,
              content: [
                {
                  id: "posting-1",
                  name: "Product Engineer",
                  company: { identifier: "synthetic-board" },
                  releasedDate: "2026-12-09T21:23:39.221Z",
                  location: {
                    city: "Bengaluru",
                    region: "Karnataka",
                    country: "in",
                    fullLocation: "Bengaluru, India",
                    hybrid: true,
                  },
                  typeOfEmployment: { label: "Full-time" },
                },
                { id: "posting-2" },
              ],
            }),
            { status: 200 },
          ),
      ),
    );
    let invalid = 0;
    const jobs = await new SmartRecruitersConnector().fetch(
      company,
      undefined,
      () => {
        invalid += 1;
      },
    );
    expect(jobs).toMatchObject([
      {
        sourceId: "posting-1",
        title: "Product Engineer",
        url: "https://jobs.smartrecruiters.com/synthetic-board/posting-1",
        locations: ["Bengaluru, India"],
        workMode: "Hybrid",
        employmentType: "Full-time",
        source: "smartrecruiters",
      },
    ]);
    expect(invalid).toBe(1);
  });

  it("stops when a paginated board returns no more records", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            offset: 0,
            limit: 100,
            totalFound: 10,
            content: [],
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    expect(await new SmartRecruitersConnector().fetch(company)).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("hydrates omitted job-ad text from the public detail endpoint", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            totalFound: 1,
            content: [
              {
                id: "posting-detail",
                name: "Platform Engineer",
                company: { identifier: "synthetic-board" },
              },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "posting-detail",
            postingUrl: "https://jobs.example.test/posting-detail",
            applyUrl: "https://jobs.example.test/posting-detail/apply",
            jobAd: {
              sections: {
                jobDescription: { text: "TypeScript, PostgreSQL; 4-7 years" },
              },
            },
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const jobs = await new SmartRecruitersConnector().fetch(company);
    expect(jobs[0]).toMatchObject({
      description: "TypeScript, PostgreSQL; 4-7 years",
      postingUrl: "https://jobs.example.test/posting-detail",
      url: "https://jobs.example.test/posting-detail/apply",
      minExperience: 4,
      maxExperience: 7,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
