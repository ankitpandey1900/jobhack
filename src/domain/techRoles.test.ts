import { describe, expect, it } from "vitest";
import { isTechTitle } from "./techRoles";

describe("isTechTitle", () => {
  it.each([
    "Senior Software Engineer",
    "Staff Machine Learning Engineer",
    "Principal Site Reliability Engineer",
    "Data Scientist / Senior Data Scientist",
    "Senior Analytics Engineer, Product",
    "Associate Product Manager",
    "Senior Product Manager, AI Platform & Ecosystem",
    "DevOps Engineer",
    "Full Stack Developer",
    "Senior Software Engineer with Accounting Experience (Chile)",
  ])("keeps %s", (title) => expect(isTechTitle(title)).toBe(true));

  it.each([
    "Enterprise Sales Engineer - UK",
    "Account Executive, Enterprise",
    "Director, Technical Account Management",
    "Executive Assistant",
    "Senior Accounting Analyst",
    "Program Manager - Voice of the Customer Programs",
    "Senior Partner Solutions Architect",
    "Junior Service Desk Analyst",
    "Technical Recruiter",
    "Executive Technical Producer",
  ])("drops %s", (title) => expect(isTechTitle(title)).toBe(false));
});
