import { afterEach, describe, expect, it, vi } from "vitest";
import { GreenhouseConnector } from "./greenhouse";

describe("Greenhouse normalization with synthetic source payload", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("maps public board job fields to the normalized model", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              jobs: [
                {
                  id: 42,
                  title: "Product Engineer",
                  content: "Build tools",
                  absolute_url: "https://careers.example/jobs/42",
                  location: { name: "Remote - India" },
                  updated_at: "2026-12-01T10:00:00.000Z",
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
      ),
    );
    const jobs = await new GreenhouseConnector().fetch({
      id: "company",
      name: "Synthetic Example",
      source: "greenhouse",
      boardId: "synthetic-board",
      active: true,
      isProductCompany: true,
      classificationVerified: true,
    });
    expect(jobs).toMatchObject([
      {
        sourceId: "42",
        title: "Product Engineer",
        url: "https://careers.example/jobs/42",
        locations: ["Remote - India"],
        workMode: "Remote",
        source: "greenhouse",
      },
    ]);
    expect(jobs[0].postedAt).toBeNull();
  });
});
