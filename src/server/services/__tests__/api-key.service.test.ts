import { eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { apiKeys } from "@/db/schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import {
  API_KEY_PREFIX,
  createApiKey,
  hashApiKey,
  listApiKeys,
  revokeApiKey,
  verifyApiKey,
} from "@/server/services";
import { cleanupTestUsers, createTestUser } from "./test-helpers";

describe("API Key Service", () => {
  afterEach(async () => {
    await cleanupTestUsers();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("hashes generated keys with SHA-256 and never persists or exposes plaintext", async () => {
    const userId = await createTestUser("apikey-hash");

    const { keyRecord, plaintextKey } = await createApiKey(userId, {
      name: "Chrome Work Laptop",
    });

    expect(plaintextKey.startsWith(API_KEY_PREFIX)).toBe(true);
    expect(plaintextKey.length).toBeGreaterThan(40);
    expect(keyRecord.keyPrefix).toBe(plaintextKey.slice(0, 12));
    expect("keyHash" in keyRecord).toBe(false);

    const [stored] = await db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.id, keyRecord.id));

    expect(stored).toBeDefined();
    expect(stored.keyHash).toBe(hashApiKey(plaintextKey));
    expect(stored.keyHash).not.toBe(plaintextKey);
    expect(stored.revokedAt).toBeNull();
  });

  it("isolates listed keys per user without leaking keyHash", async () => {
    const userA = await createTestUser("apikey-a");
    const userB = await createTestUser("apikey-b");

    await createApiKey(userA, { name: "User A Key" });
    await createApiKey(userB, { name: "User B Key" });

    const keysA = await listApiKeys(userA);
    const keysB = await listApiKeys(userB);

    expect(keysA).toHaveLength(1);
    expect(keysA[0].name).toBe("User A Key");
    expect("keyHash" in keysA[0]).toBe(false);

    expect(keysB).toHaveLength(1);
    expect(keysB[0].name).toBe("User B Key");
  });

  it("verifies active keys, updates lastUsedAt, enforces tenant ownership on revoke, and rejects revoked keys", async () => {
    const ownerId = await createTestUser("apikey-owner");
    const intruderId = await createTestUser("apikey-intruder");

    const { keyRecord, plaintextKey } = await createApiKey(ownerId, {
      name: "Personal Desktop",
    });

    expect(await verifyApiKey("not_a_valid_key")).toBeNull();
    expect(await verifyApiKey(`${API_KEY_PREFIX}${"0".repeat(64)}`)).toBeNull();

    const verified = await verifyApiKey(plaintextKey);
    expect(verified).toEqual({ userId: ownerId, keyId: keyRecord.id });

    const [afterUse] = await listApiKeys(ownerId);
    expect(afterUse.lastUsedAt).not.toBeNull();

    await expect(revokeApiKey(intruderId, keyRecord.id)).rejects.toThrow(
      NotFoundError,
    );

    const revoked = await revokeApiKey(ownerId, keyRecord.id);
    expect(revoked.revokedAt).not.toBeNull();

    expect(await verifyApiKey(plaintextKey)).toBeNull();
  });

  it("rejects empty or overly long key names", async () => {
    const userId = await createTestUser("apikey-invalid");

    await expect(createApiKey(userId, { name: "   " })).rejects.toThrow(
      ValidationError,
    );
    await expect(
      createApiKey(userId, { name: "a".repeat(61) }),
    ).rejects.toThrow(ValidationError);
  });
});
