"use server";

import { revalidatePath } from "next/cache";
import type {
  ApplicationContactRecord,
  ContactRecord,
  OutreachTemplateRecord,
} from "@/db/schema";
import {
  type ActionResult,
  formatZodFailure,
  handleActionError,
} from "@/lib/action-result";
import { requireSession } from "@/lib/session";
import { uuidSchema } from "@/lib/validations/common";
import {
  createAndLinkContactSchema,
  createContactSchema,
  createOutreachTemplateSchema,
  linkContactSchema,
  markContactReachedOutSchema,
  unlinkContactSchema,
  updateContactSchema,
  updateOutreachTemplateSchema,
  type CreateAndLinkContactInput,
  type CreateContactInput,
  type CreateOutreachTemplateInput,
  type LinkContactInput,
  type UnlinkContactInput,
  type UpdateContactInput,
  type UpdateOutreachTemplateInput,
} from "@/lib/validations/contacts.schema";
import {
  createAndLinkContact,
  createContact,
  createTemplate,
  deleteContact,
  deleteTemplate,
  linkContactToApplication,
  markContactReachedOut,
  unlinkContactFromApplication,
  updateContact,
  updateTemplate,
  type CreateAndLinkContactResult,
  type MarkReachedOutResult,
} from "@/server/services/contact.service";

/**
 * Creates a new CRM contact owned by the authenticated user.
 */
export async function createContactAction(
  input: CreateContactInput,
): Promise<ActionResult<ContactRecord>> {
  const session = await requireSession();
  const parsed = createContactSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const created = await createContact(session.user.id, parsed.data);
    revalidatePath("/contacts");
    revalidatePath("/");
    return { success: true, data: created };
  } catch (error) {
    return handleActionError(error, "contacts/actions");
  }
}

/**
 * Updates an owned CRM contact.
 */
export async function updateContactAction(
  contactId: string,
  input: UpdateContactInput,
): Promise<ActionResult<ContactRecord>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(contactId);

  if (!parsedId.success) {
    return { success: false, error: "Invalid contact ID." };
  }

  const parsedInput = updateContactSchema.safeParse(input);
  if (!parsedInput.success) {
    return {
      success: false,
      ...formatZodFailure(parsedInput.error),
    };
  }

  try {
    const updated = await updateContact(
      session.user.id,
      parsedId.data,
      parsedInput.data,
    );
    revalidatePath("/contacts");
    revalidatePath("/");
    return { success: true, data: updated };
  } catch (error) {
    return handleActionError(error, "contacts/actions");
  }
}

/**
 * Deletes an owned CRM contact and cascades application links.
 */
export async function deleteContactAction(
  contactId: string,
): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(contactId);

  if (!parsedId.success) {
    return { success: false, error: "Invalid contact ID." };
  }

  try {
    await deleteContact(session.user.id, parsedId.data);
    revalidatePath("/contacts");
    revalidatePath("/");
    return { success: true, data: { id: parsedId.data } };
  } catch (error) {
    return handleActionError(error, "contacts/actions");
  }
}

/**
 * Logs outreach to an owned contact (updating lastContactedAt and optionally inserting
 * an application FOLLOW_UP timeline event in one transaction).
 */
export async function markContactReachedOutAction(
  contactId: string,
  applicationId?: string,
  note?: string | null,
): Promise<ActionResult<MarkReachedOutResult>> {
  const session = await requireSession();
  const parsed = markContactReachedOutSchema.safeParse({
    contactId,
    applicationId,
    note,
  });

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const result = await markContactReachedOut(
      session.user.id,
      parsed.data.contactId,
      parsed.data.applicationId,
      { note: parsed.data.note },
    );
    revalidatePath("/contacts");
    revalidatePath("/");
    return { success: true, data: result };
  } catch (error) {
    return handleActionError(error, "contacts/actions");
  }
}

/**
 * Links an owned contact to an owned job application.
 */
export async function linkContactToApplicationAction(
  input: LinkContactInput,
): Promise<ActionResult<ApplicationContactRecord>> {
  const session = await requireSession();
  const parsed = linkContactSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const linked = await linkContactToApplication(
      session.user.id,
      parsed.data.applicationId,
      parsed.data.contactId,
      parsed.data.roleInProcess,
    );
    revalidatePath("/");
    revalidatePath("/contacts");
    return { success: true, data: linked };
  } catch (error) {
    return handleActionError(error, "contacts/actions");
  }
}

/**
 * Atomically creates a new contact and links it to an owned job application.
 */
export async function createAndLinkContactAction(
  input: CreateAndLinkContactInput,
): Promise<ActionResult<CreateAndLinkContactResult>> {
  const session = await requireSession();
  const parsed = createAndLinkContactSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const result = await createAndLinkContact(session.user.id, parsed.data);
    revalidatePath("/");
    revalidatePath("/contacts");
    return { success: true, data: result };
  } catch (error) {
    return handleActionError(error, "contacts/actions");
  }
}

/**
 * Unlinks an owned contact from an owned job application.
 */
export async function unlinkContactFromApplicationAction(
  input: UnlinkContactInput,
): Promise<ActionResult<UnlinkContactInput>> {
  const session = await requireSession();
  const parsed = unlinkContactSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    await unlinkContactFromApplication(
      session.user.id,
      parsed.data.applicationId,
      parsed.data.contactId,
    );
    revalidatePath("/");
    revalidatePath("/contacts");
    return { success: true, data: parsed.data };
  } catch (error) {
    return handleActionError(error, "contacts/actions");
  }
}

/**
 * Creates a reusable outreach template scoped to the authenticated user.
 */
export async function createOutreachTemplateAction(
  input: CreateOutreachTemplateInput,
): Promise<ActionResult<OutreachTemplateRecord>> {
  const session = await requireSession();
  const parsed = createOutreachTemplateSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const created = await createTemplate(session.user.id, parsed.data);
    revalidatePath("/contacts");
    revalidatePath("/");
    return { success: true, data: created };
  } catch (error) {
    return handleActionError(error, "contacts/actions");
  }
}

/**
 * Updates an owned outreach template.
 */
export async function updateOutreachTemplateAction(
  templateId: string,
  input: UpdateOutreachTemplateInput,
): Promise<ActionResult<OutreachTemplateRecord>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(templateId);

  if (!parsedId.success) {
    return { success: false, error: "Invalid template ID." };
  }

  const parsedInput = updateOutreachTemplateSchema.safeParse(input);
  if (!parsedInput.success) {
    return {
      success: false,
      ...formatZodFailure(parsedInput.error),
    };
  }

  try {
    const updated = await updateTemplate(
      session.user.id,
      parsedId.data,
      parsedInput.data,
    );
    revalidatePath("/contacts");
    revalidatePath("/");
    return { success: true, data: updated };
  } catch (error) {
    return handleActionError(error, "contacts/actions");
  }
}

/**
 * Deletes an owned outreach template.
 */
export async function deleteOutreachTemplateAction(
  templateId: string,
): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(templateId);

  if (!parsedId.success) {
    return { success: false, error: "Invalid template ID." };
  }

  try {
    await deleteTemplate(session.user.id, parsedId.data);
    revalidatePath("/contacts");
    revalidatePath("/");
    return { success: true, data: { id: parsedId.data } };
  } catch (error) {
    return handleActionError(error, "contacts/actions");
  }
}
