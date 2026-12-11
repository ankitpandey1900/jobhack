import { describe, expect, it } from "vitest";
import { outsideSearchLinks } from "./outsideSearch";

describe("outsideSearchLinks", () => {
  it("carries the search text and city", () => {
    const l = outsideSearchLinks("Data Engineer", "Pune");
    expect(l.linkedin).toBe(
      "https://www.linkedin.com/jobs/search/?keywords=Data%20Engineer&location=Pune",
    );
    expect(l.naukri).toBe(
      "https://www.naukri.com/data-engineer-jobs?k=Data%20Engineer&l=Pune",
    );
  });
  it("falls back to a broad search in India and escapes odd characters", () => {
    const l = outsideSearchLinks("  ", "");
    expect(l.linkedin).toContain("keywords=software%20engineer&location=India");
    expect(outsideSearchLinks("C++ & .NET", "").naukri).toContain(
      "/c-net-jobs?k=C%2B%2B%20%26%20.NET",
    );
  });
});
