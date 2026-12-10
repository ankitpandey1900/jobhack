import { describe, expect, it } from "vitest";
import {
  companyNameKey,
  suppliedTargetCount,
  targetCompanies,
} from "./companyDirectory";
import { companyRegistrySeeds } from "./companies";

describe("company target registry import", () => {
  it("imports the supplied list without duplicate company names", () => {
    const uniqueNames = new Set(
      targetCompanies.map((company) => companyNameKey(company.name)),
    );
    expect(suppliedTargetCount).toBe(155);
    expect(targetCompanies).toHaveLength(154);
    expect(uniqueNames.size).toBe(targetCompanies.length);
    expect(companyRegistrySeeds).toHaveLength(targetCompanies.length);
  });

  it("assigns target categories and keeps new companies inactive and unverified", () => {
    const razorpay = companyRegistrySeeds.find(
      (company) => company.name === "Razorpay",
    );
    const google = companyRegistrySeeds.find(
      (company) => company.name === "Google",
    );
    const newTarget = companyRegistrySeeds.find(
      (company) => company.name === "Hasura",
    );
    expect(razorpay?.category).toBe("Fintech & financial products");
    expect(google?.companyOrigin).toBe("Global");
    expect(newTarget).toMatchObject({
      verificationStatus: "Unverified",
      active: false,
      classificationVerified: false,
      isProductCompany: false,
    });
    expect(newTarget?.website).toBeUndefined();
    expect(newTarget?.careersUrl).toBeUndefined();
    expect(newTarget?.boardId).toBeUndefined();
  });

  it("activates only the three manually verified source seeds", () => {
    expect(
      companyRegistrySeeds
        .filter((company) => company.active)
        .map((company) => company.name)
        .sort(),
    ).toEqual(["Freshworks", "Groww", "Razorpay"]);
    expect(
      companyRegistrySeeds
        .filter((company) => company.active)
        .every(
          (company) =>
            company.verificationStatus === "Verified" &&
            company.classificationVerified &&
            company.isProductCompany &&
            company.boardId,
        ),
    ).toBe(true);
  });
});
