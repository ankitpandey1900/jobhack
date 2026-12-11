import { companyNameKey, targetCompanies } from "./companyDirectory";

export type ConnectorProvider =
  "greenhouse" | "lever" | "ashby" | "smartrecruiters" | "jooble" | "workday" | "amazon";
export type CompanyVerificationStatus =
  "Unverified" | "Pending" | "Verified" | "Failed" | "Disabled";
export type CompanySeed = {
  name: string;
  website?: string;
  careersUrl?: string;
  category: string;
  companyOrigin: "India-origin" | "Global" | "Unknown";
  businessModel:
    | "Product"
    | "Product-led platform"
    | "Hardware/product engineering"
    | "Unverified";
  priorityLevel: "High" | "Medium" | "Low";
  atsProvider: string;
  verificationStatus: CompanyVerificationStatus;
  verificationEvidenceUrl?: string;
  verificationNotes: string;
  verifiedJobCount?: number;
  verifiedAt?: Date;
  source?: ConnectorProvider;
  boardId?: string;
  classificationVerified: boolean;
  isProductCompany: boolean;
  priority: number;
  active?: boolean;
};

const evidenceDate = new Date("2026-12-10T00:00:00.000Z");
const curated: CompanySeed[] = [
  {
    name: "Freshworks",
    website: "https://freshworks.com",
    careersUrl: "https://careers.freshworks.com",
    category: "SaaS & enterprise software",
    companyOrigin: "India-origin",
    businessModel: "Product",
    priorityLevel: "High",
    atsProvider: "SmartRecruiters",
    verificationStatus: "Verified",
    verificationEvidenceUrl: "https://careers.freshworks.com",
    verificationNotes:
      "Official careers host resolves to SmartRecruiters Freshworks board. Public API returned postings and a public posting URL returned HTTP 200.",
    verifiedJobCount: 109,
    verifiedAt: evidenceDate,
    source: "smartrecruiters",
    boardId: "Freshworks",
    classificationVerified: true,
    isProductCompany: true,
    priority: 10,
    active: true,
  },
  {
    name: "Zoho",
    website: "https://zoho.com",
    careersUrl: "https://www.zoho.com/careers/",
    category: "SaaS & enterprise software",
    companyOrigin: "India-origin",
    businessModel: "Product",
    priorityLevel: "High",
    atsProvider: "Unknown / Zoho careers portal",
    verificationStatus: "Pending",
    verificationNotes:
      "Official careers page found; the ATS and exact public board endpoint are not identified. No source configured.",
    classificationVerified: false,
    isProductCompany: false,
    priority: 9,
  },
  {
    name: "Razorpay",
    website: "https://razorpay.com",
    careersUrl: "https://razorpay.com/careers/",
    category: "Fintech & financial products",
    companyOrigin: "India-origin",
    businessModel: "Product-led platform",
    priorityLevel: "High",
    atsProvider: "Greenhouse",
    verificationStatus: "Verified",
    verificationEvidenceUrl: "https://razorpay.com/careers/",
    verificationNotes:
      "Official careers page links to the Razorpay Software Private Limited Greenhouse board. Public Greenhouse endpoint returned 17 postings.",
    verifiedJobCount: 17,
    verifiedAt: evidenceDate,
    source: "greenhouse",
    boardId: "razorpaysoftwareprivatelimited",
    classificationVerified: true,
    isProductCompany: true,
    priority: 8,
    active: true,
  },
  {
    name: "PhonePe",
    website: "https://phonepe.com",
    careersUrl: "https://www.phonepe.com/careers/",
    category: "Fintech & financial products",
    companyOrigin: "India-origin",
    businessModel: "Product-led platform",
    priorityLevel: "High",
    atsProvider: "Not confirmed (SmartRecruiters public endpoint candidate)",
    verificationStatus: "Pending",
    verificationNotes:
      "Official careers site uses its own job-openings page. A SmartRecruiters board identifier returned public postings, but an official link to that board was not confirmed; no source configured.",
    classificationVerified: false,
    isProductCompany: false,
    priority: 7,
  },
  {
    name: "Postman",
    website: "https://postman.com",
    careersUrl: "https://www.postman.com/company/careers/",
    category: "Developer tools, cloud & cybersecurity",
    companyOrigin: "India-origin",
    businessModel: "Product",
    priorityLevel: "High",
    atsProvider: "Workday",
    verificationStatus: "Disabled",
    verificationNotes:
      "Official careers page links applications to Workday. The current connectors do not support Workday.",
    classificationVerified: false,
    isProductCompany: false,
    priority: 6,
  },
  {
    name: "BrowserStack",
    website: "https://browserstack.com",
    careersUrl: "https://www.browserstack.com/careers",
    category: "SaaS & enterprise software",
    companyOrigin: "India-origin",
    businessModel: "Product",
    priorityLevel: "High",
    atsProvider: "Workday",
    verificationStatus: "Disabled",
    verificationNotes:
      "Official careers page links to BrowserStack's Workday job site. Workday is unsupported by the current connectors.",
    classificationVerified: false,
    isProductCompany: false,
    priority: 5,
  },
  {
    name: "Atlassian",
    website: "https://atlassian.com",
    careersUrl: "https://www.atlassian.com/company/careers/all-jobs",
    category: "Global product companies with India teams",
    companyOrigin: "Global",
    businessModel: "Product",
    priorityLevel: "Low",
    atsProvider: "iCIMS",
    verificationStatus: "Disabled",
    verificationNotes:
      "Official job detail's Apply link points to globalcareers-atlassian.icims.com. iCIMS is unsupported by the current connectors.",
    classificationVerified: false,
    isProductCompany: false,
    priority: 4,
  },
  {
    name: "Groww",
    website: "https://groww.in",
    careersUrl: "https://groww.in/careers",
    category: "Fintech & financial products",
    companyOrigin: "India-origin",
    businessModel: "Product-led platform",
    priorityLevel: "High",
    atsProvider: "Greenhouse",
    verificationStatus: "Verified",
    verificationEvidenceUrl: "https://groww.in/careers",
    verificationNotes:
      "Official careers page links to the Greenhouse board at job-boards.eu.greenhouse.io/groww. Public Greenhouse API returned 11 postings.",
    verifiedJobCount: 11,
    verifiedAt: evidenceDate,
    source: "greenhouse",
    boardId: "groww",
    classificationVerified: true,
    isProductCompany: true,
    priority: 3,
    active: true,
  },
  {
    name: "Zerodha",
    website: "https://zerodha.com",
    careersUrl: "https://careers.zerodha.com/",
    category: "Fintech & financial products",
    companyOrigin: "India-origin",
    businessModel: "Product-led platform",
    priorityLevel: "High",
    atsProvider: "Unknown / company careers site",
    verificationStatus: "Pending",
    verificationNotes:
      "Official careers site lists roles, but the publishing platform and public endpoint could not be confirmed.",
    classificationVerified: false,
    isProductCompany: false,
    priority: 2,
  },
  {
    name: "Chargebee",
    website: "https://chargebee.com",
    careersUrl: "https://www.chargebee.com/company/careers/",
    category: "SaaS & enterprise software",
    companyOrigin: "India-origin",
    businessModel: "Product",
    priorityLevel: "High",
    atsProvider: "Unknown / LinkedIn Jobs and Chargebee careers portal",
    verificationStatus: "Pending",
    verificationNotes:
      "Official hiring page directs candidates to LinkedIn Jobs; the branded jobs portal does not expose a verified supported ATS board.",
    classificationVerified: false,
    isProductCompany: false,
    priority: 1,
  },
];

const curatedByName = new Map(
  curated.map((company) => [companyNameKey(company.name), company]),
);
export const companyRegistrySeeds: CompanySeed[] = targetCompanies.map(
  (target) => {
    const known = curatedByName.get(companyNameKey(target.name));
    if (known) return { ...known, ...target };
    return {
      ...target,
      atsProvider: "Unknown",
      verificationStatus: "Unverified",
      verificationNotes:
        "Imported from the user-supplied target list. Website, careers URL, and ATS board have not been verified.",
      classificationVerified: false,
      isProductCompany: false,
      active: false,
      priority:
        target.priorityLevel === "High"
          ? 10
          : target.priorityLevel === "Medium"
            ? 5
            : 1,
    };
  },
);

export const seeds = curated;

export function eligibleCompany(c: {
  active: boolean;
  isProductCompany: boolean;
  classificationVerified: boolean;
  verificationStatus?: string;
}) {
  return (
    c.active &&
    c.isProductCompany &&
    c.classificationVerified &&
    c.verificationStatus === "Verified"
  );
}
