import { GreenhouseConnector } from "../src/connectors/greenhouse";
import { SmartRecruitersConnector } from "../src/connectors/smartrecruiters";
import {
  dedupeJobs,
  checkPublicJobUrl,
  type CompanyConfig,
  type JobConnector,
} from "../src/connectors/types";

const sources: Array<{ config: CompanyConfig; connector: JobConnector }> = [
  {
    config: {
      id: "freshworks",
      name: "Freshworks",
      source: "smartrecruiters",
      boardId: "Freshworks",
      active: false,
      isProductCompany: true,
      classificationVerified: true,
    },
    connector: new SmartRecruitersConnector(),
  },
  {
    config: {
      id: "razorpay",
      name: "Razorpay",
      source: "greenhouse",
      boardId: "razorpaysoftwareprivatelimited",
      active: false,
      isProductCompany: true,
      classificationVerified: true,
    },
    connector: new GreenhouseConnector(),
  },
  {
    config: {
      id: "groww",
      name: "Groww",
      source: "greenhouse",
      boardId: "groww",
      active: false,
      isProductCompany: true,
      classificationVerified: true,
    },
    connector: new GreenhouseConnector(),
  },
];

async function main() {
  const results = [];
  for (const { config, connector } of sources) {
    const startedAt = Date.now();
    let invalidJobs = 0;
    const jobs = await connector.fetch(
      config,
      AbortSignal.timeout(30000),
      () => {
        invalidJobs += 1;
      },
    );
    const uniqueJobs = dedupeJobs(jobs);
    if (!uniqueJobs.length)
      throw new Error(`${config.name}: live board returned no valid jobs.`);
    let sample: (typeof uniqueJobs)[number] | undefined;
    let sampleUrlStatus: number | null = null;
    for (const candidate of uniqueJobs.slice(0, 5)) {
      const pageUrl = candidate.postingUrl ?? candidate.url;
      const response = await checkPublicJobUrl(
        pageUrl,
        AbortSignal.timeout(15000),
      );
      sampleUrlStatus = response.status;
      if (response.ok) {
        sample = candidate;
        break;
      }
    }
    results.push({
      company: config.name,
      provider: connector.source,
      boardId: config.boardId,
      status: sample ? "verified" : "feed-live-link-unverified",
      jobsFound: uniqueJobs.length,
      duplicatesIgnored: jobs.length - uniqueJobs.length,
      invalidJobs,
      sampleTitle: sample?.title ?? null,
      sampleUrl: sample?.postingUrl ?? sample?.url ?? null,
      applicationUrl: sample?.url ?? null,
      sampleUrlStatus,
      durationMs: Date.now() - startedAt,
    });
  }
  process.stdout.write(
    `${JSON.stringify({ liveVerificationAt: new Date().toISOString(), results }, null, 2)}\n`,
  );
  const failed = results.filter((result) => result.status !== "verified");
  if (failed.length)
    throw new Error(
      `Live source checks need follow-up: ${failed.map((item) => item.company).join(", ")}.`,
    );
}

void main().catch((error) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
