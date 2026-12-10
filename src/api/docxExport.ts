import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";

const headings = new Set([
  "summary",
  "profile",
  "objective",
  "skills",
  "technical skills",
  "core skills",
  "technologies",
  "experience",
  "work experience",
  "professional experience",
  "employment history",
  "projects",
  "selected projects",
  "education",
  "academic background",
  "certifications",
  "certificates",
]);

export async function exportResumeDocx(
  contentText: string,
  relevantLineNumbers: number[],
): Promise<Buffer> {
  const relevant = new Set(relevantLineNumbers);
  const children = contentText.split("\n").map((text, index) => {
    const heading = headings.has(text.trim().toLowerCase());
    return new Paragraph({
      ...(heading ? { heading: HeadingLevel.HEADING_1 } : {}),
      children: [new TextRun({ text, bold: relevant.has(index + 1) })],
    });
  });
  const document = new Document({
    sections: [{ properties: {}, children }],
  });
  return Packer.toBuffer(document);
}
