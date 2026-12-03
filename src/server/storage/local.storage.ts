import { createReadStream } from "node:fs";
import { access, mkdir, unlink, writeFile } from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";
import type { Readable } from "node:stream";
import { NotFoundError, ValidationError } from "@/server/errors";
import type { StorageProvider, UploadFileInput, UploadFileResult } from "./types";

const SAFE_STORAGE_KEY_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.[a-z0-9]+)?$/i;

/**
 * Stores binary objects on the local filesystem outside public/ using randomized UUID keys.
 */
export class LocalStorageProvider implements StorageProvider {
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
  }

  private resolveSafePath(storageKey: string): string {
    if (!SAFE_STORAGE_KEY_REGEX.test(storageKey)) {
      throw new ValidationError("Invalid storage key format.");
    }

    const resolved = path.resolve(this.baseDir, storageKey);
    const relative = path.relative(this.baseDir, resolved);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new ValidationError("Storage path escapes base directory.");
    }

    return resolved;
  }

  async upload(input: UploadFileInput): Promise<UploadFileResult> {
    const rawExt = input.extension ?? ".pdf";
    const normalizedExt = rawExt.startsWith(".") ? rawExt.toLowerCase() : `.${rawExt.toLowerCase()}`;
    if (!/^\.[a-z0-9]+$/.test(normalizedExt)) {
      throw new ValidationError("Invalid file extension.");
    }

    const storageKey = `${crypto.randomUUID()}${normalizedExt}`;
    const targetPath = this.resolveSafePath(storageKey);

    await mkdir(this.baseDir, { recursive: true });
    await writeFile(targetPath, input.buffer);

    return {
      storageKey,
      fileSizeBytes: input.buffer.byteLength,
    };
  }

  async getStream(storageKey: string): Promise<Readable> {
    const targetPath = this.resolveSafePath(storageKey);
    try {
      await access(targetPath);
    } catch {
      throw new NotFoundError("Stored file could not be found.");
    }
    return createReadStream(targetPath);
  }

  async delete(storageKey: string): Promise<void> {
    const targetPath = this.resolveSafePath(storageKey);
    try {
      await unlink(targetPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return;
      }
      throw error;
    }
  }
}
