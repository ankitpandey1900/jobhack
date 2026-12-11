import { z } from "zod";
export const applicationStatuses = [
  "Discovered",
  "Saved",
  "Shortlisted",
  "Application prepared",
  "Applied",
  "Assessment",
  "Interview",
  "Offer",
  "Rejected",
  "Withdrawn",
] as const;
// The order an application normally moves in. Rejected and Withdrawn can happen at any point, so they are not in it.
const progress = [
  "Discovered",
  "Saved",
  "Shortlisted",
  "Application prepared",
  "Applied",
  "Assessment",
  "Interview",
  "Offer",
];
// Adding or applying to a job again must not drag it back from a later stage.
export function keepFurtherStatus(current: string, incoming: string) {
  const from = progress.indexOf(current);
  const to = progress.indexOf(incoming);
  return from > to && to !== -1 ? current : incoming;
}
export const applicationRequestSchema = z.object({
  jobId: z.string().uuid(),
  status: z.enum(applicationStatuses),
  notes: z.string().max(5000).optional(),
  interviewAt: z.coerce.date().optional(),
  followUpAt: z.coerce.date().optional(),
  resumeId: z.string().uuid().optional(),
  coverLetter: z.string().max(12000).optional(),
});
