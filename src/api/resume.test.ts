import { describe, it, expect } from "vitest";
import { extractResumeFields } from "./resume";
describe("resume field extraction", () => {
  it("extracts contact and common technical skills for user review", () => {
    const result = extractResumeFields(
      "Asha Dev\nasha@example.com\n+91 9876543210\nTypeScript React and PostgreSQL",
    );
    expect(result.email).toBe("asha@example.com");
    expect(result.phone).toContain("9876543210");
    expect(result.skills).toContain("TypeScript");
    expect(result.needsReview).toBe(true);
  });
});
