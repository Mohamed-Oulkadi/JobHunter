import { z } from "zod";
import { APPLICATION_EVENT_TYPES } from "@/db/schema";
import { uuidSchema } from "./common";

export const eventTypeSchema = z.enum(APPLICATION_EVENT_TYPES);

export const createEventSchema = z.object({
  applicationId: uuidSchema,
  eventType: eventTypeSchema,
  title: z.string().trim().min(1, "Event title is required").max(200),
  details: z.string().max(10_000).nullable().optional(),
  eventDate: z.coerce.date(),
});

export const createEventBodySchema = createEventSchema.omit({
  applicationId: true,
});

export const updateEventSchema = z
  .object({
    eventType: eventTypeSchema,
    title: z.string().trim().min(1, "Event title is required").max(200),
    details: z.string().max(10_000).nullable(),
    eventDate: z.coerce.date(),
  })
  .partial();

export type CreateEventInput = z.input<typeof createEventSchema>;
export type CreateEventBodyInput = z.input<typeof createEventBodySchema>;
export type UpdateEventInput = z.input<typeof updateEventSchema>;
