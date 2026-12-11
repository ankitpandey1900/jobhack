import { describe, expect, it } from "vitest";
import { syncDue } from "./selfSchedule";

const now = Date.parse("2026-12-11T21:00:00Z");
const ago = (m: number) => new Date(now - m * 60_000);

describe("syncDue", () => {
  it("runs when nothing ever ran", () => expect(syncDue(null, now)).toBe(true));
  it("waits while the last run is recent", () => {
    expect(syncDue({ status: "succeeded", startedAt: ago(30) }, now)).toBe(
      false,
    );
    expect(syncDue({ status: "partial", startedAt: ago(59) }, now)).toBe(false);
  });
  it("runs once an hour has passed", () =>
    expect(syncDue({ status: "succeeded", startedAt: ago(61) }, now)).toBe(
      true,
    ));
  it("leaves a fresh running sync alone but replaces a dead one", () => {
    expect(syncDue({ status: "running", startedAt: ago(5) }, now)).toBe(false);
    expect(syncDue({ status: "running", startedAt: ago(16) }, now)).toBe(true);
  });
});
