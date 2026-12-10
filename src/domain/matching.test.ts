import { describe, it, expect } from "vitest";
import { scoreJob } from "./matching";
import { eligibleCompany } from "./companies";
import { dedupeJobs, type NormalizedJob } from "../connectors/types";
const base = {
  title: "Senior TypeScript Engineer",
  description: "Build web products with TypeScript, React and PostgreSQL",
  locations: ["Bengaluru"],
  workMode: "Hybrid",
  minExperience: 4,
  maxExperience: 7,
  company: {
    isProductCompany: true,
    classificationVerified: true,
    active: true,
  },
};
describe("matching engine", () => {
  it("calculates weighted score and explanations deterministically", () => {
    const r = scoreJob(base, {
      roles: ["Engineer"],
      skills: ["TypeScript", "React", "Python"],
      locations: ["Bengaluru"],
      workModes: ["Hybrid"],
      minExperience: 3,
      maxExperience: 8,
    });
    expect(r.score).toBe(87);
    expect(r.matchingSkills).toEqual(["TypeScript", "React"]);
    expect(r.requiredSkills).toEqual(["TypeScript", "PostgreSQL", "React"]);
    expect(r.missingSkills).toEqual(["PostgreSQL"]);
  });
  it("blocks unverified company and hard role mismatch", () => {
    expect(
      scoreJob(
        {
          ...base,
          company: { ...base.company, classificationVerified: false },
        },
        { roles: [], skills: [], locations: [], workModes: [] },
      ).score,
    ).toBe(0);
    expect(
      scoreJob(base, {
        roles: ["Designer"],
        skills: [],
        locations: [],
        workModes: [],
      }).eligible,
    ).toBe(false);
  });
  it("checks product company eligibility explicitly", () => {
    expect(
      eligibleCompany({
        active: true,
        isProductCompany: true,
        classificationVerified: true,
        verificationStatus: "Verified",
      }),
    ).toBe(true);
    expect(
      eligibleCompany({
        active: true,
        isProductCompany: true,
        classificationVerified: false,
      }),
    ).toBe(false);
  });
});
describe("source deduplication", () => {
  it("deduplicates source identifiers", () => {
    const job: NormalizedJob = {
      source: "lever",
      sourceId: "one",
      title: "Engineer",
      description: "",
      url: "https://example.com/job",
      locations: [],
      workMode: null,
      employmentType: null,
      postedAt: null,
    };
    expect(dedupeJobs([job, job])).toHaveLength(1);
  });
});
