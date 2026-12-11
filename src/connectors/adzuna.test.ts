import { afterEach, describe, expect, it, vi } from "vitest";
import { AdzunaConnector } from "./adzuna";

const company = {
  id: "c",
  name: "Cognizant",
  source: "adzuna" as const,
  boardId: "Cognizant",
  active: true,
  isProductCompany: true,
  classificationVerified: true,
};

describe("Adzuna connector with synthetic payloads", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("keeps only this employer's listings", async () => {
    vi.stubEnv("ADZUNA_APP_ID", "id");
    vi.stubEnv("ADZUNA_APP_KEY", "key");
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              results: [
                {
                  id: 1,
                  title: "Java Developer",
                  company: { display_name: "Cognizant" },
                  description: "3-5 years Java",
                  redirect_url: "https://adzuna/1",
                  location: { display_name: "Chennai, Tamil Nadu" },
                  created: "2026-12-10T00:00:00Z",
                  contract_time: "full_time",
                },
                {
                  id: 2,
                  title: "Java Developer",
                  company: { display_name: "Some Other Co" },
                  description: "x",
                  redirect_url: "https://adzuna/2",
                },
              ],
            }),
          ),
      ),
    );
    const jobs = await new AdzunaConnector().fetch(company);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      sourceId: "1",
      minExperience: 3,
      maxExperience: 5,
      locations: ["Chennai, Tamil Nadu"],
    });
  });

  it("says so when the keys are missing", async () => {
    vi.stubEnv("ADZUNA_APP_ID", "");
    await expect(new AdzunaConnector().fetch(company)).rejects.toThrow(
      /ADZUNA_APP_ID/,
    );
  });

  it("accepts the other spellings of an employer name", async () => {
    vi.stubEnv("ADZUNA_APP_ID", "id");
    vi.stubEnv("ADZUNA_APP_KEY", "key");
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              results: [
                {
                  id: 7,
                  title: "Java Developer",
                  company: { display_name: "HCL Technologies Limited" },
                  description: "x",
                  redirect_url: "https://adzuna/7",
                },
              ],
            }),
          ),
      ),
    );
    const jobs = await new AdzunaConnector().fetch({
      ...company,
      name: "HCLTech",
      boardId: "HCLTech|HCL Technologies",
    });
    expect(jobs.map((j) => j.sourceId)).toEqual(["7"]);
  });
});
