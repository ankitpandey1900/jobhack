import { describe, expect, it } from "vitest";
import { isPublicHttpsUrl, matchesFileType, safeEqual } from "./security";

describe("security helpers", () => {
  it("compares secrets by value and length", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });

  it("checks file signatures, not the declared type", () => {
    expect(
      matchesFileType(Buffer.from("%PDF-1.7 ..."), "application/pdf"),
    ).toBe(true);
    expect(
      matchesFileType(Buffer.from("MZ executable"), "application/pdf"),
    ).toBe(false);
    const docx =
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    expect(matchesFileType(Buffer.from([0x50, 0x4b, 3, 4]), docx)).toBe(true);
    expect(matchesFileType(Buffer.from("%PDF-1.7"), docx)).toBe(false);
  });

  it("only allows public https URLs", () => {
    expect(isPublicHttpsUrl("https://careers.example.com/jobs/1")).toBe(true);
    for (const bad of [
      "http://example.com",
      "https://localhost/x",
      "https://127.0.0.1/x",
      "https://10.0.0.5/x",
      "https://192.168.1.1/x",
      "https://169.254.169.254/latest",
      "https://172.16.0.1/x",
      "https://[::1]/x",
      "not a url",
    ])
      expect(isPublicHttpsUrl(bad)).toBe(false);
  });
});
