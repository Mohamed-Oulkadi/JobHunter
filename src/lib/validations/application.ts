import { z } from "zod";
import { APPLICATION_STATUSES, WORK_MODES } from "@/db/schema";
import {
  isoDateSchema,
  optionalHttpUrlSchema,
  optionalTrimmedTextSchema,
  uuidSchema,
} from "./common";

export const applicationStatusSchema = z.enum(APPLICATION_STATUSES);
export const workModeSchema = z.enum(WORK_MODES);

const optionalUrlField = optionalHttpUrlSchema;

const applicationBaseFields = {
  companyName: z.string().trim().min(1, "Company name is required").max(200),
  roleTitle: z.string().trim().min(1, "Role title is required").max(200),
  status: applicationStatusSchema,
  workMode: workModeSchema,
  location: z.string().trim().max(200).nullable().optional(),
  salaryMin: z.number().int().min(0).max(10_000_000).nullable().optional(),
  salaryMax: z.number().int().min(0).max(10_000_000).nullable().optional(),
  currency: z.string().trim().min(1).max(10),
  jobUrl: optionalUrlField,
  jobDescriptionSnapshot: z.string().max(50_000).nullable().optional(),
  priorityRating: z.number().int().min(1).max(5),
  appliedDate: isoDateSchema.nullable().optional(),
  nextFollowUpDate: isoDateSchema.nullable().optional(),
  notes: z.string().max(20_000).nullable().optional(),
  boardOrder: z.number().int().min(0).optional(),
};

function validateSalaryRange(
  data: { salaryMin?: number | null; salaryMax?: number | null },
  ctx: z.RefinementCtx,
) {
  if (
    data.salaryMin != null &&
    data.salaryMax != null &&
    data.salaryMax < data.salaryMin
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["salaryMax"],
      message: "Maximum salary must be greater than or equal to minimum salary",
    });
  }
}

export const createApplicationSchema = z
  .object({
    ...applicationBaseFields,
    status: applicationStatusSchema.default("SAVED"),
    workMode: workModeSchema.default("HYBRID"),
    currency: z.string().trim().min(1).max(10).default("USD"),
    priorityRating: z.number().int().min(1).max(5).default(3),
  })
  .superRefine(validateSalaryRange);

export const updateApplicationSchema = z
  .object(applicationBaseFields)
  .partial()
  .superRefine(validateSalaryRange);

export const moveApplicationSchema = z.object({
  applicationId: uuidSchema,
  targetStatus: applicationStatusSchema,
  targetOrder: z.number().int().min(0),
});

export const reorderApplicationItemSchema = z.object({
  id: uuidSchema,
  status: applicationStatusSchema,
  boardOrder: z.number().int().min(0),
});

export const reorderApplicationsSchema = z.object({
  movedId: uuidSchema.optional(),
  items: z.array(reorderApplicationItemSchema).min(1).max(500),
});

export const applicationSortBySchema = z.enum([
  "boardOrder",
  "updatedAt",
  "createdAt",
  "appliedDate",
  "nextFollowUpDate",
  "priorityRating",
  "matchScore",
  "companyName",
  "roleTitle",
  "status",
]);

export const applicationFilterSchema = z.object({
  status: z.union([applicationStatusSchema, z.array(applicationStatusSchema)]).optional(),
  workMode: workModeSchema.optional(),
  minPriority: z.number().int().min(1).max(5).optional(),
  search: z.string().trim().max(200).optional(),
  showClosed: z.boolean().optional(),
  followUpDueOnly: z.boolean().optional(),
  sortBy: applicationSortBySchema.default("boardOrder"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});

export const logFollowUpSchema = z.object({
  applicationId: uuidSchema,
  note: optionalTrimmedTextSchema(2000),
  snoozeDays: z.number().int().min(1).max(90).default(7),
});

export type CreateApplicationInput = z.input<typeof createApplicationSchema>;
export type UpdateApplicationInput = z.input<typeof updateApplicationSchema>;
export type MoveApplicationInput = z.input<typeof moveApplicationSchema>;
export type ReorderApplicationsInput = z.input<typeof reorderApplicationsSchema>;
export type ApplicationFilterInput = z.input<typeof applicationFilterSchema>;
export type LogFollowUpInput = z.input<typeof logFollowUpSchema>;
