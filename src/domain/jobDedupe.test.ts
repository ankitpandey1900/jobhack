import { describe, expect, it } from "vitest";
import { dedupeJobs } from "./jobDedupe";

const row = (
  id: string,
  o: Partial<{
    title: string;
    company: string;
    locations: string[];
    exp: number | null;
  }> = {},
) => ({
  id,
  job: {
    title: o.title ?? "Software Engineer",
    company: { name: o.company ?? "Coinbase" },
    locations: o.locations ?? ["Remote - USA"],
    minExperience: o.exp === undefined ? 3 : o.exp,
  },
});

describe("dedupeJobs", () => {
  it("keeps the first copy of a repeated posting", () => {
    const out = dedupeJobs([
      row("a"),
      row("b", { title: " software  engineer " }),
      row("c"),
    ]);
    expect(out.map((r) => r.id)).toEqual(["a"]);
  });
  it("keeps roles that differ in company, place or experience", () => {
    const out = dedupeJobs([
      row("a"),
      row("b", { company: "Okta" }),
      row("c", { locations: ["Pune"] }),
      row("d", { exp: 1 }),
      row("e", { locations: ["remote - usa"] }),
    ]);
    expect(out.map((r) => r.id)).toEqual(["a", "b", "c", "d"]);
  });
});
