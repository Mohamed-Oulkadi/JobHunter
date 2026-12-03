import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { apiKeys } from "@/db/schema";
import { parseWithSchema, uuidSchema } from "@/lib/validations/common";
import {
  createApiKeySchema,
  type CreateApiKeyInput,
} from "@/lib/validations/ingest.schema";
import { NotFoundError } from "@/server/errors";
import type { ServiceDeps } from "./helpers";

export const API_KEY_PREFIX = "jtc_live_";
export const API_KEY_DISPLAY_PREFIX_LENGTH = 12;

export interface SafeApiKey {
  id: string;
  userId: string;
  name: string;
  keyPrefix: string;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface CreateApiKeyResult {
  keyRecord: SafeApiKey;
  plaintextKey: string;
}

const SAFE_API_KEY_COLUMNS = {
  id: apiKeys.id,
  userId: apiKeys.userId,
  name: apiKeys.name,
  keyPrefix: apiKeys.keyPrefix,
  lastUsedAt: apiKeys.lastUsedAt,
  revokedAt: apiKeys.revokedAt,
  createdAt: apiKeys.createdAt,
};

/**
 * Computes the SHA-256 hex digest used to store and verify Personal API Keys.
 */
export function hashApiKey(plaintextKey: string): string {
  return createHash("sha256").update(plaintextKey).digest("hex");
}

/**
 * Generates a Personal API Key, persists only its SHA-256 hash and non-sensitive prefix,
 * and returns the full plaintext secret exactly once.
 */
export async function createApiKey(
  userId: string,
  rawInput: CreateApiKeyInput | string,
  deps: ServiceDeps = {},
): Promise<CreateApiKeyResult> {
  const dbClient = deps.db ?? db;
  const input = parseWithSchema(
    createApiKeySchema,
    typeof rawInput === "string" ? { name: rawInput } : rawInput,
  );

  const plaintextKey = `${API_KEY_PREFIX}${randomBytes(32).toString("hex")}`;
  const keyPrefix = plaintextKey.slice(0, API_KEY_DISPLAY_PREFIX_LENGTH);
  const keyHash = hashApiKey(plaintextKey);

  const [keyRecord] = await dbClient
    .insert(apiKeys)
    .values({
      userId,
      name: input.name,
      keyPrefix,
      keyHash,
    })
    .returning(SAFE_API_KEY_COLUMNS);

  return {
    keyRecord,
    plaintextKey,
  };
}

/**
 * Authenticates an incoming Bearer API key against active (non-revoked) hashed keys.
 */
export async function verifyApiKey(
  plaintextKey: string,
  deps: ServiceDeps = {},
): Promise<{ userId: string; keyId: string } | null> {
  const trimmed = typeof plaintextKey === "string" ? plaintextKey.trim() : "";
  if (
    !trimmed.startsWith(API_KEY_PREFIX) ||
    trimmed.length <= API_KEY_PREFIX.length
  ) {
    return null;
  }

  const dbClient = deps.db ?? db;
  const keyHash = hashApiKey(trimmed);

  const [match] = await dbClient
    .select({
      id: apiKeys.id,
      userId: apiKeys.userId,
    })
    .from(apiKeys)
    .where(and(eq(apiKeys.keyHash, keyHash), isNull(apiKeys.revokedAt)))
    .limit(1);

  if (!match) {
    return null;
  }

  try {
    await dbClient
      .update(apiKeys)
      .set({ lastUsedAt: new Date() })
      .where(eq(apiKeys.id, match.id));
  } catch {
    // Non-fatal metadata update; do not block valid authentication.
  }

  return {
    userId: match.userId,
    keyId: match.id,
  };
}

/**
 * Lists non-sensitive API key metadata owned by the authenticated user.
 */
export async function listApiKeys(
  userId: string,
  deps: ServiceDeps = {},
): Promise<SafeApiKey[]> {
  const dbClient = deps.db ?? db;
  return dbClient
    .select(SAFE_API_KEY_COLUMNS)
    .from(apiKeys)
    .where(eq(apiKeys.userId, userId))
    .orderBy(desc(apiKeys.createdAt));
}

/**
 * Revokes an API key owned by the authenticated user so it can no longer authenticate requests.
 */
export async function revokeApiKey(
  userId: string,
  keyId: string,
  deps: ServiceDeps = {},
): Promise<SafeApiKey> {
  const dbClient = deps.db ?? db;
  const parsedKeyId = parseWithSchema(uuidSchema, keyId);

  const [existing] = await dbClient
    .select(SAFE_API_KEY_COLUMNS)
    .from(apiKeys)
    .where(and(eq(apiKeys.id, parsedKeyId), eq(apiKeys.userId, userId)))
    .limit(1);

  if (!existing) {
    throw new NotFoundError("API key not found.");
  }

  if (existing.revokedAt) {
    return existing;
  }

  const [updated] = await dbClient
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, parsedKeyId), eq(apiKeys.userId, userId)))
    .returning(SAFE_API_KEY_COLUMNS);

  return updated;
}
