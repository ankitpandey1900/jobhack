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
export const applicationRequestSchema = z.object({
  jobId: z.string().uuid(),
  status: z.enum(applicationStatuses),
  notes: z.string().max(5000).optional(),
  interviewAt: z.coerce.date().optional(),
  followUpAt: z.coerce.date().optional(),
  resumeId: z.string().uuid().optional(),
  coverLetter: z.string().max(12000).optional(),
});
