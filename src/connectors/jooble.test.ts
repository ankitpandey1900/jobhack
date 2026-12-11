import { afterEach, describe, expect, it, vi } from "vitest";
import { JoobleConnector, joobleGap } from "./jooble";

const company = (boardId: string) => ({
  id: "c",
  name: boardId.split("|")[0],
  source: "jooble" as const,
  boardId,
  active: true,
  isProductCompany: true,
  classificationVerified: true,
});
const page = (jobs: unknown[]) => new Response(JSON.stringify({ jobs }));
const job = (id: number, employer: string) => ({
  id,
  title: "Java Developer",
  company: employer,
  snippet: "3-5 years Java",
  link: `https://jooble.org/jdp/${id}`,
  location: "Chennai",
  type: "Full-time",
  updated: "2026-12-10T12:55:35.3870000",
});

describe("Jooble connector with synthetic payloads", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("keeps this employer's listings, including other spellings", async () => {
    vi.stubEnv("JOOBLE_API_KEY", "key");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        page([job(1, "HCL Technologies Limited"), job(2, "Some Other Co")]),
      )
      .mockResolvedValue(page([]));
    vi.stubGlobal("fetch", fetchMock);
    const jobs = await new JoobleConnector().fetch(
      company("HCLTech|HCL Technologies"),
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      sourceId: "1",
      minExperience: 3,
      maxExperience: 5,
      locations: ["Chennai"],
    });
    expect(jobs[0].postedAt).toBeInstanceOf(Date);
    expect(fetchMock.mock.calls[0][0]).toBe("https://in.jooble.org/api/key");
  });

  it("does not call Jooble again within 12 hours", async () => {
    vi.stubEnv("JOOBLE_API_KEY", "key");
    const fetchMock = vi.fn().mockResolvedValue(page([]));
    vi.stubGlobal("fetch", fetchMock);
    const connector = new JoobleConnector();
    await connector.fetch(company("Wipro"));
    const calls = fetchMock.mock.calls.length;
    expect(await connector.fetch(company("Wipro"))).toEqual([]);
    expect(fetchMock.mock.calls.length).toBe(calls);
  });

  it("tries again right away after a failed fetch", async () => {
    vi.stubEnv("JOOBLE_API_KEY", "key");
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValue(page([]));
    vi.stubGlobal("fetch", fetchMock);
    const connector = new JoobleConnector();
    await expect(connector.fetch(company("Genpact"))).rejects.toThrow();
    await connector.fetch(company("Genpact"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("waits out the 12 hours after Jooble says we asked too often", async () => {
    vi.stubEnv("JOOBLE_API_KEY", "key");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("", { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);
    const connector = new JoobleConnector();
    await expect(connector.fetch(company("Mphasis"))).rejects.toThrow("429");
    expect(await connector.fetch(company("Mphasis"))).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reads and writes the clock through the swappable store", async () => {
    vi.stubEnv("JOOBLE_API_KEY", "key");
    const seen: string[] = [];
    const original = joobleGap.store;
    joobleGap.store = {
      get: async () => (seen.push("get"), Date.now()),
      set: async () => void seen.push("set"),
      clear: async () => void seen.push("clear"),
    };
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await new JoobleConnector().fetch(company("Persistent"))).toEqual(
      [],
    );
    joobleGap.store = original;
    expect(seen).toEqual(["get"]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says so when the key is missing", async () => {
    vi.stubEnv("JOOBLE_API_KEY", "");
    await expect(
      new JoobleConnector().fetch(company("Infosys")),
    ).rejects.toThrow(/JOOBLE_API_KEY/);
  });
});
