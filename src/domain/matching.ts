export type Preferences = {
  roles: string[];
  skills: string[];
  locations: string[];
  workModes: string[];
  minExperience?: number;
  maxExperience?: number;
  threshold?: number;
  weights?: Partial<
    Record<"skills" | "title" | "experience" | "location" | "workMode", number>
  >;
};
export type MatchJob = {
  title: string;
  description: string;
  locations: string[];
  workMode?: string | null;
  /** Skills already extracted at sync time; skips re-scanning the description. */
  skills?: string[];
  minExperience?: number | null;
  maxExperience?: number | null;
  company: {
    isProductCompany: boolean;
    classificationVerified: boolean;
    active: boolean;
  };
};
export const matchWeights = {
  skills: 0.4,
  title: 0.25,
  experience: 0.15,
  location: 0.1,
  workMode: 0.1,
};
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9+#. ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
// Indian city names that mean the same place, so "Bangalore" matches "Bengaluru".
const cityAliases: [RegExp, string][] = [
  [/\bbengaluru\b/g, "bangalore"],
  [/\bgurugram\b/g, "gurgaon"],
  [/\bbombay\b/g, "mumbai"],
  [/\bmadras\b/g, "chennai"],
  [/\bcalcutta\b/g, "kolkata"],
  [/\bpoona\b/g, "pune"],
  [/\bnew delhi\b/g, "delhi"],
];
export const normLoc = (s: string) =>
  cityAliases.reduce((t, [re, to]) => t.replace(re, to), norm(s));
const skillVocabulary = [
  "TypeScript",
  "JavaScript",
  "Python",
  "Java",
  "Go",
  "C++",
  "C#",
  "Ruby",
  "PHP",
  "Rust",
  "Scala",
  "Kotlin",
  "Swift",
  "SQL",
  "PostgreSQL",
  "MySQL",
  "MongoDB",
  "Redis",
  "React",
  "Next.js",
  "Node.js",
  "Angular",
  "Vue.js",
  "AWS",
  "Azure",
  "Google Cloud",
  "Docker",
  "Kubernetes",
  "Terraform",
  "Linux",
  "Apache Spark",
  "Kafka",
  "Airflow",
  "Machine Learning",
  "TensorFlow",
  "PyTorch",
  "LLM",
  "GraphQL",
  "REST API",
  "CI/CD",
  "Git",
  "Figma",
  "Salesforce",
  "Product Management",
  "Data Analysis",
  "Project Management",
];
const containsTerm = (text: string, term: string) => {
  const escaped = norm(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^| )${escaped}( |$)`).test(text);
};
export function extractRequiredSkills(title: string, description: string) {
  const body = norm(`${title} ${description}`);
  return skillVocabulary.filter((skill) => containsTerm(body, skill));
}
export function scoreJob(job: MatchJob, p: Preferences) {
  const weights = { ...matchWeights, ...p.weights };
  const available = p.skills.filter((s) => norm(s));
  const requiredSkills =
    job.skills ?? extractRequiredSkills(job.title, job.description);
  const candidateSkillKeys = new Set(available.map(norm));
  const matchingSkills = requiredSkills.filter((skill) =>
    candidateSkillKeys.has(norm(skill)),
  );
  const missingSkills = requiredSkills.filter(
    (skill) => !candidateSkillKeys.has(norm(skill)),
  );
  const skill = requiredSkills.length
    ? (matchingSkills.length / requiredSkills.length) * 100
    : available.length
      ? 50
      : 0;
  const jobTitle = norm(job.title);
  const title = p.roles.some((r) => {
    const role = norm(r);
    // An empty normalised title (e.g. non-Latin text) must never match every role.
    return (
      Boolean(role && jobTitle) &&
      (jobTitle.includes(role) || role.includes(jobTitle))
    );
  })
    ? 100
    : 0;
  const min = p.minExperience,
    max = p.maxExperience;
  const exp =
    min == null && max == null
      ? 100
      : job.minExperience == null && job.maxExperience == null
        ? 60
        : (min == null ||
              job.maxExperience == null ||
              job.maxExperience >= min) &&
            (max == null ||
              job.minExperience == null ||
              job.minExperience <= max)
          ? 100
          : 0;
  const loc =
    p.locations.length === 0 || job.locations.length === 0
      ? 50
      : p.locations.some((l) =>
            job.locations.some((j) => normLoc(j).includes(normLoc(l))),
          )
        ? 100
        : 0;
  // A posting that does not state its work mode is unknown, not a mismatch.
  const mode =
    p.workModes.length === 0
      ? 100
      : !norm(job.workMode ?? "")
        ? 60
        : p.workModes.some((m) => norm(job.workMode ?? "").includes(norm(m)))
          ? 100
          : 0;
  const components = {
    skills: skill,
    title,
    experience: exp,
    location: loc,
    workMode: mode,
  };
  const total = Object.values(weights).reduce((a, b) => a + b, 0) || 1;
  const score = Math.round(
    Object.entries(components).reduce(
      (sum, [k, v]) => sum + v * (weights[k as keyof typeof weights] ?? 0),
      0,
    ) / total,
  );
  const hardFilterReasons: string[] = [];
  if (
    !job.company.isProductCompany ||
    !job.company.classificationVerified ||
    !job.company.active
  )
    hardFilterReasons.push(
      "Company is not an active, verified product company",
    );
  if (p.roles.length && !title)
    hardFilterReasons.push("Role does not match preferences");
  if ((min != null || max != null) && exp === 0)
    hardFilterReasons.push("Experience range does not match");
  if (p.locations.length && loc === 0)
    hardFilterReasons.push("Location does not match");
  if (p.workModes.length && mode === 0)
    hardFilterReasons.push("Work mode does not match");
  return {
    score: hardFilterReasons.length ? 0 : score,
    eligible: hardFilterReasons.length === 0 && score >= (p.threshold ?? 0),
    matchingSkills,
    missingSkills,
    requiredSkills,
    components,
    hardFilterReasons,
  };
}
