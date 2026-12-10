import { describe, expect, it } from "vitest";
import { createResumeDraft } from "./resumeTailoring";

describe("honest local resume tailoring", () => {
  it("reorders existing sections, highlights source lines, and reports gaps", () => {
    const source = [
      "Asha Example",
      "EDUCATION",
      "BSc Computer Science",
      "EXPERIENCE",
      "Built React dashboards for customer support teams.",
      "Managed payroll operations.",
      "SKILLS",
      "React, TypeScript",
    ].join("\n");
    const draft = createResumeDraft({
      resumeText: source,
      resumeSkills: ["React", "TypeScript"],
      jobTitle: "Frontend Engineer",
      jobDescription:
        "Build React and TypeScript applications. Must know Figma.",
      jobSkills: ["Figma"],
    });
    expect(draft.contentText.indexOf("SKILLS")).toBeLessThan(
      draft.contentText.indexOf("EDUCATION"),
    );
    expect(draft.contentText).toContain(
      "Built React dashboards for customer support teams.",
    );
    expect(draft.contentText).toContain("Managed payroll operations.");
    expect(draft.relevantSkills).toContain("React");
    expect(draft.missingSkills).toContain("Figma");
    expect(draft.relevantLineNumbers.length).toBeGreaterThan(0);
    expect(draft.contentText).not.toContain("Figma");
  });

  it("leaves unsectioned source text unchanged and never adds claims", () => {
    const source = "Asha Example\nLed the team to deliver project X.";
    const draft = createResumeDraft({
      resumeText: source,
      resumeSkills: [],
      jobTitle: "Engineering Manager",
      jobDescription: "Kubernetes and AWS",
      jobSkills: ["Kubernetes", "AWS"],
    });
    expect(draft.contentText).toBe(source);
    expect(draft.contentText).not.toContain("Kubernetes");
    expect(draft.missingSkills).toEqual(["Kubernetes", "AWS"]);
  });
});
