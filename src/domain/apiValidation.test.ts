import { describe, it, expect } from "vitest";
import { applicationRequestSchema } from "./applications";
import { notificationDedupeKey, selectNewlyMatchedJobs } from "./notifications";
describe("API input validation", () => {
  it("accepts a valid application status and UUID", () => {
    expect(
      applicationRequestSchema.safeParse({
        jobId: "d2719f20-a312-4f8b-a2e9-784d4d4df771",
        status: "Shortlisted",
      }).success,
    ).toBe(true);
  });
  it("rejects unknown status values and malformed IDs", () => {
    expect(
      applicationRequestSchema.safeParse({ jobId: "bad", status: "Hired" })
        .success,
    ).toBe(false);
  });
});
describe("notification deduplication keys", () => {
  it("uses a single key for one user digest per UTC day", () => {
    const first = new Date("2026-12-10T01:00:00Z");
    const second = new Date("2026-12-10T22:00:00Z");
    expect(notificationDedupeKey("user", "jobA", "daily", first)).toBe(
      notificationDedupeKey("user", "jobB", "daily", second),
    );
  });
  it("deduplicates individual high match alerts by user and job", () => {
    expect(notificationDedupeKey("u", "j", "instant")).toBe(
      notificationDedupeKey("u", "j", "instant"),
    );
  });
  it("selects only qualifying newly inserted jobs once", () => {
    const matches = [
      { jobId: "new", score: 90 },
      { jobId: "old", score: 99 },
      { jobId: "new", score: 90 },
      { jobId: "weak", score: 65 },
    ];
    expect(selectNewlyMatchedJobs(matches, ["new", "weak"], 80)).toEqual([
      { jobId: "new", score: 90 },
    ]);
  });
});
