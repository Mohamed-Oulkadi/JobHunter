import { getServerEnv } from "@/lib/env";
import { LocalStorageProvider } from "./local.storage";
import type { StorageProvider } from "./types";

let defaultStorageProvider: StorageProvider | undefined;

/**
 * Returns the configured StorageProvider singleton.
 */
export function getStorageProvider(): StorageProvider {
  if (!defaultStorageProvider) {
    const env = getServerEnv();
    defaultStorageProvider = new LocalStorageProvider(env.STORAGE_LOCAL_DIR);
  }
  return defaultStorageProvider;
}

export { LocalStorageProvider } from "./local.storage";
export type { StorageProvider, UploadFileInput, UploadFileResult } from "./types";
