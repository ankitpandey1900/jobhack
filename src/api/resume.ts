import pdf from "pdf-parse";
import mammoth from "mammoth";
export function extractResumeFields(text: string) {
  const email = text.match(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/)?.[0] ?? "";
  const phone = text.match(/(?:\+?91[\s-]?)?[6-9]\d{9}/)?.[0] ?? "";
  const skills = [
    "TypeScript",
    "JavaScript",
    "Node.js",
    "React",
    "Next.js",
    "Python",
    "Java",
    "SQL",
    "PostgreSQL",
    "AWS",
    "Docker",
    "Kubernetes",
    "Fastify",
    "Prisma",
  ].filter((s) => new RegExp(s.replace(/[.+]/g, "\\$&"), "i").test(text));
  return {
    name: "",
    email,
    phone,
    skills,
    workExperience: [],
    education: [],
    certifications: [],
    projects: [],
    technologies: skills,
    achievements: [],
    needsReview: true,
  };
}
export async function parseResume(buffer: Buffer, mime: string) {
  let text = "";
  if (mime === "application/pdf" || mime === "application/x-pdf")
    text = (await pdf(buffer)).text;
  else if (
    mime ===
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  )
    text = (await mammoth.extractRawText({ buffer })).value;
  else throw new Error("Only PDF and DOCX resume files are supported.");
  if (!text.trim()) throw new Error("No readable text could be extracted.");
  return { text, fields: extractResumeFields(text) };
}
