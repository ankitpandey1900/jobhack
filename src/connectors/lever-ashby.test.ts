import { afterEach, describe, expect, it, vi } from "vitest";
import { LeverConnector } from "./lever";
import { AshbyConnector } from "./ashby";
import { parseExperienceRange } from "./types";

const company = (source: "lever" | "ashby") => ({
  id: "synthetic-company",
  name: "Synthetic Fixture Co",
  source,
  boardId: "synthetic-board",
  active: true,
  isProductCompany: true,
  classificationVerified: true,
});

describe("Lever and Ashby normalization with synthetic payloads", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("parses explicit experience ranges without inventing unknown values", () => {
    expect(parseExperienceRange("Requires 4-7 years of experience")).toEqual({
      minExperience: 4,
      maxExperience: 7,
    });
    expect(parseExperienceRange("At least 5 years preferred")).toEqual({
      minExperience: 5,
      maxExperience: null,
    });
    expect(parseExperienceRange("Experience is a plus")).toEqual({
      minExperience: null,
      maxExperience: null,
    });
  });

  it("normalizes Lever fixture records and rejects missing identifiers", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify([
              {
                id: "lever-1",
                text: "Product Engineer",
                descriptionPlain: "Synthetic test posting",
                hostedUrl: "https://example.test/lever-1",
                categories: { location: "India", commitment: "Full-time" },
                workplaceType: "remote",
                createdAt: 1796112000000,
              },
            ]),
            { status: 200 },
          ),
      ),
    );
    const jobs = await new LeverConnector().fetch(company("lever"));
    expect(jobs[0]).toMatchObject({
      sourceId: "lever-1",
      title: "Product Engineer",
      locations: ["India"],
      source: "lever",
    });
    expect(jobs[0].postedAt?.toISOString()).toBe("2026-12-01T08:00:00.000Z");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify([{}]), { status: 200 })),
    );
    let invalidCount = 0;
    const malformed = await new LeverConnector().fetch(
      company("lever"),
      undefined,
      () => {
        invalidCount += 1;
      },
    );
    expect(malformed).toEqual([]);
    expect(invalidCount).toBe(1);
  });

  it("normalizes Ashby fixture records and validates the board response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              jobs: [
                {
                  id: "ashby-1",
                  title: "Product Engineer",
                  descriptionPlain: "Synthetic test posting",
                  jobUrl: "https://example.test/ashby-1",
                  location: "India",
                  workplaceType: "Hybrid",
                  employmentType: "Full-time",
                  publishedAt: "2026-12-02T00:00:00.000Z",
                },
              ],
            }),
            { status: 200 },
          ),
      ),
    );
    const jobs = await new AshbyConnector().fetch(company("ashby"));
    expect(jobs[0]).toMatchObject({
      sourceId: "ashby-1",
      title: "Product Engineer",
      locations: ["India"],
      workMode: "Hybrid",
      source: "ashby",
    });
    expect(jobs[0].postedAt?.toISOString()).toBe("2026-12-02T00:00:00.000Z");

    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ jobs: "bad" }), { status: 200 }),
      ),
    );
    await expect(
      new AshbyConnector().fetch(company("ashby")),
    ).rejects.toThrow();
  });
});
