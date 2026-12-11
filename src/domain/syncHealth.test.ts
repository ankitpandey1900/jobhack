import { describe, expect, it } from "vitest";
import { ago, syncHealth } from "./syncHealth";

const now = Date.parse("2026-12-11T21:00:00Z");
const at = (h: number) => new Date(now - h * 3600_000).toISOString();

describe("syncHealth", () => {
  it("is healthy when the newest sync is recent", () => {
    const h = syncHealth(
      [{ name: "A", active: true, lastSyncedAt: at(0.5) }],
      now,
    );
    expect(h).toMatchObject({
      stalled: false,
      minutesAgo: 30,
      behind: [],
      failing: [],
    });
  });
  it("says stalled when nothing synced for over 2 hours", () => {
    const h = syncHealth(
      [{ name: "A", active: true, lastSyncedAt: at(8) }],
      now,
    );
    expect(h.stalled).toBe(true);
    expect(h.minutesAgo).toBe(480);
  });
  it("lists companies that are behind or failing, and ignores inactive ones", () => {
    const h = syncHealth(
      [
        { name: "Fresh", active: true, lastSyncedAt: at(0.2) },
        { name: "Old", active: true, lastSyncedAt: at(5) },
        { name: "Never", active: true },
        {
          name: "Bad",
          active: true,
          lastSyncedAt: at(0.2),
          lastSyncError: "HTTP 429",
        },
        { name: "Off", active: false, lastSyncedAt: at(99) },
      ],
      now,
    );
    expect(h.behind).toEqual(["Old", "Never"]);
    expect(h.failing).toEqual([{ name: "Bad", error: "HTTP 429" }]);
  });
  it("is stalled when no company has ever synced", () => {
    expect(syncHealth([{ name: "A", active: true }], now).stalled).toBe(true);
  });
  it("words the age", () => {
    expect([ago(5), ago(180), ago(4320)]).toEqual([
      "5 min ago",
      "3 hours ago",
      "3 days ago",
    ]);
  });
});
