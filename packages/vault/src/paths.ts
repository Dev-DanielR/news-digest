import { homedir } from "node:os";
import { join } from "node:path";
import { mkdirSync } from "node:fs";

/** User data dir: %LOCALAPPDATA%/news-digest/vault or ~/.news-digest/vault */
export function defaultUserDataDir(): string {
  const local = process.env.LOCALAPPDATA;
  if (local) {
    return join(local, "news-digest", "vault");
  }
  return join(homedir(), ".news-digest", "vault");
}

export function resolveUserDataDir(override?: string): string {
  const dir = override ?? process.env.VAULT_DATA_DIR ?? defaultUserDataDir();
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function dbPath(dataDir: string): string {
  return join(dataDir, "vault.sqlite");
}

export function secretsFilePath(dataDir: string): string {
  return join(dataDir, "secrets.enc");
}
