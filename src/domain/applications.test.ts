import { describe, expect, it } from "vitest";
import { keepFurtherStatus } from "./applications";

describe("keepFurtherStatus", () => {
  it("does not move a job back from a later stage", () => {
    expect(keepFurtherStatus("Interview", "Applied")).toBe("Interview");
    expect(keepFurtherStatus("Applied", "Shortlisted")).toBe("Applied");
  });
  it("moves forward and allows ending states", () => {
    expect(keepFurtherStatus("Shortlisted", "Applied")).toBe("Applied");
    expect(keepFurtherStatus("Interview", "Rejected")).toBe("Rejected");
  });
  it("lets a rejected job be added again", () => {
    expect(keepFurtherStatus("Rejected", "Shortlisted")).toBe("Shortlisted");
  });
});
