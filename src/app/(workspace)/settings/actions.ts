"use server";

import { revalidatePath } from "next/cache";
import {
  type ActionResult,
  formatZodFailure,
  handleActionError,
} from "@/lib/action-result";
import { requireSession } from "@/lib/session";
import { uuidSchema } from "@/lib/validations/common";
import {
  createApiKeySchema,
  type CreateApiKeyInput,
} from "@/lib/validations/ingest.schema";
import {
  createApiKey,
  revokeApiKey,
  type CreateApiKeyResult,
  type SafeApiKey,
} from "@/server/services/api-key.service";

/**
 * Generates a new Personal API Key for browser bookmarklet clipping and returns
 * its plaintext secret once.
 */
export async function createApiKeyAction(
  input: CreateApiKeyInput,
): Promise<ActionResult<CreateApiKeyResult>> {
  const session = await requireSession();
  const parsed = createApiKeySchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const result = await createApiKey(session.user.id, parsed.data);
    revalidatePath("/settings");
    return { success: true, data: result };
  } catch (error) {
    return handleActionError(error, "settings/actions");
  }
}

/**
 * Revokes an existing Personal API Key owned by the authenticated user.
 */
export async function revokeApiKeyAction(
  keyId: string,
): Promise<ActionResult<SafeApiKey>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(keyId);

  if (!parsedId.success) {
    return {
      success: false,
      error: "Invalid API key ID.",
    };
  }

  try {
    const revoked = await revokeApiKey(session.user.id, parsedId.data);
    revalidatePath("/settings");
    return { success: true, data: revoked };
  } catch (error) {
    return handleActionError(error, "settings/actions");
  }
}
