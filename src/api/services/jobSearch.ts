import { z } from "zod";
import { Prisma } from "@prisma/client";
import { normLoc } from "../../domain/matching";
import { db } from "../context";

const cityGroups = [
  ["bangalore", "bengaluru"],
  ["gurgaon", "gurugram"],
  ["mumbai", "bombay"],
  ["chennai", "madras"],
  ["kolkata", "calcutta"],
  ["pune", "poona"],
  ["delhi"],
];
const indiaWords = [
  "india",
  ...cityGroups.flat(),
  "hyderabad",
  "noida",
  "ahmedabad",
  "kochi",
  "jaipur",
  "indore",
  "chandigarh",
  "coimbatore",
  "thiruvananthapuram",
];
// Matches the location filter in the database so it covers every job, not just the newest few hundred.
async function jobIdsInPlaces(patterns: string[]) {
  const rows = await db.$queryRaw<{ id: string }[]>(
    Prisma.sql`SELECT id FROM "Job" WHERE "isOpen" = true AND EXISTS (SELECT 1 FROM unnest(locations) AS place WHERE place ILIKE ANY(${patterns}))`,
  );
  return rows.map((row) => row.id);
}
export const indiaPlace =
  /india|bengaluru|bangalore|hyderabad|pune|mumbai|delhi|gurgaon|gurugram|noida|chennai|kolkata|ahmedabad|kochi|jaipur|indore|chandigarh|coimbatore|thiruvananthapuram/i;

// The filters a person can save as a search. They match the filters on the Jobs page.
export const savedFilters = z
  .object({
    q: z.string().max(120).optional(),
    location: z.string().max(80).optional(),
    workMode: z.enum(["Remote", "Hybrid", "On-site"]).optional(),
    india: z.boolean().optional(),
    kind: z.enum(["product", "services"]).optional(),
    maxExp: z.number().int().min(0).max(30).optional(),
  })
  .refine(
    (f) =>
      Object.values(f).some((v) => v !== undefined && v !== "" && v !== false),
    "Choose at least one filter to save.",
  );
export type JobFilters = {
  q?: string;
  location?: string;
  workMode?: string;
  india?: boolean;
  kind?: string;
  maxExp?: number;
  company?: string;
};

// The database filter for open jobs from eligible companies that match the search.
export async function buildJobWhere(query: JobFilters) {
  const idSets: string[][] = [];
  if (query.india)
    idSets.push(await jobIdsInPlaces(indiaWords.map((w) => `%${w}%`)));
  if (query.location?.trim()) {
    const key = normLoc(query.location);
    const group = cityGroups.find((g) => g.includes(key)) ?? [key];
    idSets.push(await jobIdsInPlaces(group.map((w) => `%${w}%`)));
  }
  const idFilter = idSets.length
    ? idSets.reduce((a, b) => {
        const keep = new Set(b);
        return a.filter((id) => keep.has(id));
      })
    : null;
  const eligibleJob = {
    isOpen: true,
    ...(idFilter ? { id: { in: idFilter } } : {}),
    company: {
      active: true,
      isProductCompany: true,
      classificationVerified: true,
      verificationStatus: "Verified",
      source: { is: { active: true } },
      ...(query.company ? { name: query.company } : {}),
      ...(query.kind === "services"
        ? { businessModel: "Services" }
        : query.kind === "product"
          ? { businessModel: { startsWith: "Product" } }
          : {}),
    },
    ...(query.maxExp !== undefined
      ? {
          AND: [
            {
              OR: [
                { minExperience: null },
                { minExperience: { lte: query.maxExp } },
              ],
            },
          ],
        }
      : {}),
    ...(query.workMode
      ? {
          workMode: {
            contains: query.workMode,
            mode: "insensitive" as const,
          },
        }
      : {}),
    ...(query.q
      ? {
          OR: [
            { title: { contains: query.q, mode: "insensitive" as const } },
            {
              company: {
                name: { contains: query.q, mode: "insensitive" as const },
              },
            },
          ],
        }
      : {}),
  };
  return eligibleJob;
}
