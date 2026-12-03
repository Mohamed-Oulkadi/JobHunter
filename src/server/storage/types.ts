import type { Readable } from "node:stream";

export interface UploadFileInput {
  buffer: Buffer;
  extension?: string;
}

export interface UploadFileResult {
  storageKey: string;
  fileSizeBytes: number;
}

/**
 * Abstraction for binary document storage so local disk can later swap cleanly to S3/R2.
 */
export interface StorageProvider {
  upload(input: UploadFileInput): Promise<UploadFileResult>;
  getStream(storageKey: string): Promise<Readable>;
  delete(storageKey: string): Promise<void>;
}
