import { afterEach, describe, expect, it, vi } from "vitest";
import { AmazonConnector } from "./amazon";

const company = (boardId: string) => ({
  id: "1",
  name: "Amazon India",
  source: "amazon" as const,
  boardId,
  active: true,
  isProductCompany: true,
  classificationVerified: true,
});
afterEach(() => vi.unstubAllGlobals());

describe("AmazonConnector", () => {
  it("maps a search result and asks only for the country and tech categories", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            hits: 1,
            jobs: [
              {
                id_icims: "3001",
                title: "SDE II",
                job_path: "/en/jobs/3001/sde-ii",
                normalized_location: "Bengaluru, Karnataka, IND",
                posted_date: "December 10, 2026",
                description: "Build <b>services</b>",
                basic_qualifications: "- 3+ years of Java experience",
              },
            ],
          }),
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const jobs = await new AmazonConnector().fetch(company("ind"));
    expect(jobs[0]).toMatchObject({
      sourceId: "3001",
      title: "SDE II",
      url: "https://www.amazon.jobs/en/jobs/3001/sde-ii",
      locations: ["Bengaluru, Karnataka, IND"],
      minExperience: 3,
    });
    expect(jobs[0].postedAt).toBeInstanceOf(Date);
    const url = decodeURIComponent(String((fetchMock.mock.calls as any)[0][0]));
    expect(url).toContain("normalized_country_code[]=IND");
    expect(url).toContain("category[]=software-development");
  });
  it("skips records missing an id or link and rejects a bad board", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              hits: 2,
              jobs: [{ title: "No id" }, { id_icims: "1", title: "No path" }],
            }),
          ),
      ),
    );
    expect(await new AmazonConnector().fetch(company("IND"))).toEqual([]);
    await expect(new AmazonConnector().fetch(company("India"))).rejects.toThrow(
      "country code",
    );
  });
});
