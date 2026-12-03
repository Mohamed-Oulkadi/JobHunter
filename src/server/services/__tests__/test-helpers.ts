import crypto from "node:crypto";
import { rm } from "node:fs/promises";
import path from "node:path";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { user } from "@/db/schema";
import { LocalStorageProvider } from "@/server/storage";

const createdUserIds: string[] = [];
const createdStorageDirs: string[] = [];

export async function createTestUser(label = "test-user"): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(user).values({
    id,
    name: `${label} ${id.slice(0, 6)}`,
    email: `${label}-${id}@test.local`,
    emailVerified: true,
  });
  createdUserIds.push(id);
  return id;
}

export async function cleanupTestUsers(): Promise<void> {
  if (createdUserIds.length === 0) {
    return;
  }
  const ids = createdUserIds.splice(0, createdUserIds.length);
  await db.delete(user).where(inArray(user.id, ids));
}

export function createTestStorage(): LocalStorageProvider {
  const dir = path.resolve(process.cwd(), "uploads", `.vitest-${crypto.randomUUID()}`);
  createdStorageDirs.push(dir);
  return new LocalStorageProvider(dir);
}

export async function cleanupTestStorage(): Promise<void> {
  const dirs = createdStorageDirs.splice(0, createdStorageDirs.length);
  await Promise.all(
    dirs.map((dir) => rm(dir, { recursive: true, force: true }).catch(() => undefined)),
  );
}

export function createValidPdfBuffer(extraContent = "Sample Resume PDF"): Buffer {
  return Buffer.from(`%PDF-1.4\n${extraContent}\n%%EOF\n`, "ascii");
}
