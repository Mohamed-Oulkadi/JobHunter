import { z } from "zod";
import { DOCUMENT_TYPES } from "@/db/schema";
import { uuidSchema } from "./common";

export const documentTypeSchema = z.enum(DOCUMENT_TYPES);

export const uploadDocumentMetadataSchema = z.object({
  label: z.string().trim().min(1, "Document label is required").max(200),
  docType: documentTypeSchema,
  language: z.string().trim().min(1).max(16).default("EN"),
});

export const attachDocumentSchema = z.object({
  applicationId: uuidSchema,
  documentId: uuidSchema,
});

export type UploadDocumentMetadataInput = z.input<typeof uploadDocumentMetadataSchema>;
export type AttachDocumentInput = z.input<typeof attachDocumentSchema>;
