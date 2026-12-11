export type Job = {
  id: string;
  title: string;
  company: { name: string; category: string; website?: string | null };
  locations: string[];
  minExperience?: number | null;
  maxExperience?: number | null;
  discoveredAt?: string | null;
  workMode?: string | null;
  employmentType?: string | null;
  postedAt?: string | null;
  url: string;
  source: string;
  matchScore?: number | null;
  matchingSkills?: string[];
  missingSkills?: string[];
  breakdown?: Record<string, number> | null;
  weights?: Record<string, number> | null;
};
