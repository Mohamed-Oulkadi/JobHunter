"use server";

import { revalidatePath } from "next/cache";
import type { DocumentRecord } from "@/db/schema";
import {
  type ActionResult,
  formatZodFailure,
  handleActionError,
} from "@/lib/action-result";
import { requireSession } from "@/lib/session";
import { uuidSchema } from "@/lib/validations/common";
import {
  attachDocumentSchema,
  renameDocumentSchema,
} from "@/lib/validations/document";
import {
  attachDocumentToApplication,
  deleteDocument,
  detachDocumentFromApplication,
  renameDocument,
} from "@/server/services/document.service";

/**
 * Renames the display label of an owned document.
 */
export async function renameDocumentAction(
  documentId: string,
  label: string,
): Promise<ActionResult<DocumentRecord>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(documentId);

  if (!parsedId.success) {
    return { success: false, error: "Invalid document ID." };
  }

  const parsedInput = renameDocumentSchema.safeParse({ label });
  if (!parsedInput.success) {
    return {
      success: false,
      ...formatZodFailure(parsedInput.error),
    };
  }

  try {
    const updated = await renameDocument(
      session.user.id,
      parsedId.data,
      parsedInput.data,
    );
    revalidatePath("/documents");
    revalidatePath("/");
    return { success: true, data: updated };
  } catch (error) {
    return handleActionError(error, "documents/actions");
  }
}

/**
 * Deletes an owned document record and removes its underlying binary file via StorageProvider.
 */
export async function deleteDocumentAction(
  documentId: string,
): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(documentId);

  if (!parsedId.success) {
    return { success: false, error: "Invalid document ID." };
  }

  try {
    await deleteDocument(session.user.id, parsedId.data);
    revalidatePath("/documents");
    revalidatePath("/");
    return { success: true, data: { id: parsedId.data } };
  } catch (error) {
    return handleActionError(error, "documents/actions");
  }
}

/**
 * Attaches an owned PDF document to an owned job application.
 */
export async function attachDocumentAction(
  applicationId: string,
  documentId: string,
): Promise<ActionResult<{ applicationId: string; documentId: string }>> {
  const session = await requireSession();
  const parsed = attachDocumentSchema.safeParse({ applicationId, documentId });

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    await attachDocumentToApplication(session.user.id, parsed.data);
    revalidatePath("/");
    revalidatePath("/documents");
    return { success: true, data: parsed.data };
  } catch (error) {
    return handleActionError(error, "documents/actions");
  }
}

/**
 * Detaches an owned PDF document from an owned job application without deleting the library file.
 */
export async function detachDocumentAction(
  applicationId: string,
  documentId: string,
): Promise<ActionResult<{ applicationId: string; documentId: string }>> {
  const session = await requireSession();
  const parsed = attachDocumentSchema.safeParse({ applicationId, documentId });

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    await detachDocumentFromApplication(session.user.id, parsed.data);
    revalidatePath("/");
    revalidatePath("/documents");
    return { success: true, data: parsed.data };
  } catch (error) {
    return handleActionError(error, "documents/actions");
  }
}
