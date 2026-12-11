import { describe, expect, it } from "vitest";
import { visitCutoff } from "./visitCutoff";

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};
const minute = 60 * 1000;
const t0 = 1_800_000_000_000;

describe("visitCutoff", () => {
  it("marks nothing as new on the first visit", () => {
    expect(visitCutoff("u", t0, memory())).toBeNull();
  });
  it("uses the end of the last visit once 30 quiet minutes have passed", () => {
    const store = memory();
    visitCutoff("u", t0, store);
    visitCutoff("u", t0 + 10 * minute, store);
    expect(visitCutoff("u", t0 + 100 * minute, store)).toBe(t0 + 10 * minute);
  });
  it("keeps the same cutoff while the person keeps coming back within 30 minutes", () => {
    const store = memory();
    visitCutoff("u", t0, store);
    visitCutoff("u", t0 + 100 * minute, store);
    expect(visitCutoff("u", t0 + 110 * minute, store)).toBe(t0);
  });
  it("keeps people separate on one browser", () => {
    const store = memory();
    visitCutoff("a", t0, store);
    visitCutoff("a", t0 + 100 * minute, store);
    expect(visitCutoff("b", t0 + 100 * minute, store)).toBeNull();
  });
});
