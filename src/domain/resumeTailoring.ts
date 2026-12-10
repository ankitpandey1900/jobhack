export type ResumeDraftInput = {
  resumeText: string;
  resumeSkills: string[];
  jobTitle: string;
  jobDescription: string;
  jobSkills?: string[];
};

export type ResumeDraft = {
  contentText: string;
  relevantSkills: string[];
  missingSkills: string[];
  relevantLineNumbers: number[];
};

const skillCatalog = [
  "TypeScript",
  "JavaScript",
  "Node.js",
  "React",
  "Next.js",
  "Python",
  "Java",
  "SQL",
  "PostgreSQL",
  "MySQL",
  "MongoDB",
  "Redis",
  "AWS",
  "Azure",
  "GCP",
  "Docker",
  "Kubernetes",
  "Fastify",
  "Express",
  "Prisma",
  "GraphQL",
  "REST",
  "Terraform",
  "Git",
  "CI/CD",
  "Machine Learning",
  "Data Analysis",
  "Figma",
];

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9+#. ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const containsTerm = (text: string, term: string) =>
  ` ${normalize(text)} `.includes(` ${normalize(term)} `);

const sectionRank = (heading: string) => {
  const h = normalize(heading);
  if (/^(summary|profile|objective)$/.test(h)) return 0;
  if (/^(skills|technical skills|core skills|technologies)$/.test(h)) return 1;
  if (
    /^(experience|work experience|professional experience|employment history)$/.test(
      h,
    )
  )
    return 2;
  if (/^(projects|selected projects)$/.test(h)) return 3;
  if (/^(education|academic background)$/.test(h)) return 4;
  if (/^(certifications|certificates)$/.test(h)) return 5;
  return 6;
};

const sectionHeading = (line: string) =>
  /^(summary|profile|objective|skills|technical skills|core skills|technologies|experience|work experience|professional experience|employment history|projects|selected projects|education|academic background|certifications|certificates)$/i.test(
    line.trim(),
  );

export function createResumeDraft(input: ResumeDraftInput): ResumeDraft {
  const sourceLines = input.resumeText.replace(/\r\n/g, "\n").split("\n");
  const description = normalize(`${input.jobTitle} ${input.jobDescription}`);
  const requestedSkills = [
    ...new Set([
      ...(input.jobSkills ?? []),
      ...skillCatalog.filter((skill) => containsTerm(description, skill)),
    ]),
  ];
  const resumeSkillNames = [...new Set(input.resumeSkills)];
  const relevantSkills = requestedSkills.filter(
    (skill) =>
      resumeSkillNames.some(
        (candidate) => normalize(candidate) === normalize(skill),
      ) || containsTerm(input.resumeText, skill),
  );
  const missingSkills = requestedSkills.filter(
    (skill) => !relevantSkills.includes(skill),
  );

  const hasHeadings = sourceLines.some((line) => sectionHeading(line));
  let lines = sourceLines;
  if (hasHeadings) {
    const prefix: string[] = [];
    const sections: Array<{ heading: string; lines: string[]; index: number }> =
      [];
    for (const line of sourceLines) {
      if (sectionHeading(line))
        sections.push({ heading: line, lines: [line], index: sections.length });
      else if (sections.length) sections[sections.length - 1].lines.push(line);
      else prefix.push(line);
    }
    sections.sort(
      (a, b) =>
        sectionRank(a.heading) - sectionRank(b.heading) || a.index - b.index,
    );
    lines = [...prefix, ...sections.flatMap((section) => section.lines)];
  }

  const relevantLineNumbers = lines.flatMap((line, index) => {
    if (!line.trim()) return [];
    const text = normalize(line);
    return relevantSkills.some((skill) => containsTerm(text, skill))
      ? [index + 1]
      : [];
  });

  // Content is copied verbatim from the reviewed source; only recognizable sections
  // are reordered. No new claims, skills, experience, or achievements are composed.
  return {
    contentText: lines.join("\n").trimEnd(),
    relevantSkills,
    missingSkills,
    relevantLineNumbers,
  };
}
