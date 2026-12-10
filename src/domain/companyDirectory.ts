export type TargetCompany = {
  name: string;
  category: string;
  companyOrigin: "India-origin" | "Global" | "Unknown";
  businessModel:
    | "Product"
    | "Product-led platform"
    | "Hardware/product engineering"
    | "Unverified";
  priorityLevel: "High" | "Medium" | "Low";
};

const groups: Array<{
  category: string;
  origin: TargetCompany["companyOrigin"];
  businessModel: TargetCompany["businessModel"];
  priorityLevel: TargetCompany["priorityLevel"];
  names: string[];
}> = [
  {
    category: "SaaS & enterprise software",
    origin: "India-origin",
    businessModel: "Product",
    priorityLevel: "High",
    names: [
      "Zoho",
      "Freshworks",
      "Chargebee",
      "Kissflow",
      "Whatfix",
      "Icertis",
      "LeadSquared",
      "Tally Solutions",
      "Newgen Software",
      "Ramco Systems",
      "Intellect Design Arena",
      "Druva",
      "Facilio",
      "Capillary Technologies",
      "RateGain",
      "CleverTap",
      "MoEngage",
      "WebEngage",
      "Netcore Cloud",
      "Gupshup",
      "Exotel",
      "Yellow.ai",
      "Uniphore",
      "Kapture CX",
      "Hiver",
      "Rocketlane",
      "Zycus",
      "Sirion",
      "Keka",
      "Darwinbox",
      "greytHR",
      "PeopleStrong",
      "ZingHR",
      "Vtiger",
      "BrowserStack",
    ],
  },
  {
    category: "Developer tools, cloud & cybersecurity",
    origin: "India-origin",
    businessModel: "Product",
    priorityLevel: "High",
    names: [
      "Postman",
      "Hasura",
      "Appsmith",
      "Atlan",
      "LambdaTest",
      "Wingify",
      "Testsigma",
      "DronaHQ",
      "SigNoz",
      "Devtron",
      "Harness",
      "CloudSEK",
      "DigiCert",
      "Securden",
      "Akamai",
      "Red Hat",
      "VMware by Broadcom",
      "ServiceNow",
      "Cisco",
      "Nutanix",
      "Palo Alto Networks",
      "Fortinet",
      "CrowdStrike",
      "Atlassian",
      "Databricks",
    ],
  },
  {
    category: "Fintech & financial products",
    origin: "India-origin",
    businessModel: "Product-led platform",
    priorityLevel: "High",
    names: [
      "Razorpay",
      "PhonePe",
      "Paytm",
      "Cashfree Payments",
      "Pine Labs",
      "Juspay",
      "Zeta",
      "Perfios",
      "M2P Fintech",
      "Open Financial Technologies",
      "Yubi",
      "Signzy",
      "Zerodha",
      "Groww",
      "Upstox",
      "Angel One",
      "CRED",
      "BharatPe",
      "Navi",
      "Policybazaar",
      "ACKO",
      "Digit Insurance",
      "Niyo",
      "KreditBee",
      "Moneyview",
    ],
  },
  {
    category: "E-commerce & consumer internet",
    origin: "India-origin",
    businessModel: "Product-led platform",
    priorityLevel: "Medium",
    names: [
      "Flipkart",
      "Amazon India",
      "Meesho",
      "Myntra",
      "Nykaa",
      "Swiggy",
      "Zomato",
      "Blinkit",
      "Zepto",
      "BigBasket",
      "Lenskart",
      "Urban Company",
      "NoBroker",
      "CARS24",
      "MakeMyTrip",
      "ixigo",
      "redBus",
      "Dream11",
      "Games24x7",
      "Nazara Technologies",
      "ShareChat",
      "Dailyhunt",
      "InMobi",
      "Ola",
      "Ather Energy",
    ],
  },
  {
    category: "Education & health technology",
    origin: "India-origin",
    businessModel: "Product",
    priorityLevel: "Medium",
    names: [
      "Practo",
      "PharmEasy",
      "HealthifyMe",
      "Cult.fit",
      "MediBuddy",
      "Innovaccer",
      "Qure.ai",
      "Niramai",
      "Physics Wallah",
      "upGrad",
      "Unacademy",
      "LEAD Group",
      "Eruditus",
      "Classplus",
      "Pineapple Academy",
    ],
  },
  {
    category: "Global product companies with India teams",
    origin: "Global",
    businessModel: "Product",
    priorityLevel: "Low",
    names: [
      "Google",
      "Microsoft",
      "Apple",
      "Meta",
      "NVIDIA",
      "Adobe",
      "Salesforce",
      "Oracle",
      "SAP",
      "Amazon",
      "Intel",
      "Qualcomm",
      "AMD",
      "Dell Technologies",
      "HP",
      "IBM",
      "Uber",
      "LinkedIn",
      "PayPal",
      "Walmart Global Tech",
      "Booking.com",
      "Expedia Group",
      "ServiceNow",
      "Workday",
      "Autodesk",
      "Intuit",
      "Synopsys",
      "Cadence Design Systems",
      "Samsung R&D Institute India",
      "Sony India",
    ],
  },
];

export const suppliedTargetCount = groups.reduce(
  (count, group) => count + group.names.length,
  0,
);

const byNormalizedName = new Map<string, TargetCompany>();
const globalOriginNames = new Set([
  "DigiCert",
  "Akamai",
  "Red Hat",
  "VMware by Broadcom",
  "ServiceNow",
  "Cisco",
  "Nutanix",
  "Palo Alto Networks",
  "Fortinet",
  "CrowdStrike",
  "Amazon India",
]);
const hardwareNames = new Set([
  "Ather Energy",
  "NVIDIA",
  "Intel",
  "Qualcomm",
  "AMD",
  "Dell Technologies",
  "HP",
  "Samsung R&D Institute India",
  "Sony India",
]);
for (const group of groups) {
  for (const name of group.names) {
    const key = name.trim().toLocaleLowerCase("en-IN");
    if (!byNormalizedName.has(key)) {
      byNormalizedName.set(key, {
        name,
        category: group.category,
        companyOrigin: globalOriginNames.has(name) ? "Global" : group.origin,
        businessModel: hardwareNames.has(name)
          ? "Hardware/product engineering"
          : group.businessModel,
        priorityLevel: group.priorityLevel,
      });
    }
  }
}

export const targetCompanies = [...byNormalizedName.values()];

export function companyNameKey(name: string) {
  return name
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en-IN");
}
