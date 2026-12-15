import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { hostname, userInfo } from "node:os";
import { secretsFilePath } from "../paths.js";
import { logger } from "../logger.js";

const SERVICE = "news-digest-vault";
const ACCOUNT_ACCESS = "central_access_token";
const ACCOUNT_REFRESH = "central_refresh_token";

type KeytarMod = {
  getPassword: (service: string, account: string) => Promise<string | null>;
  setPassword: (service: string, account: string, password: string) => Promise<void>;
  deletePassword: (service: string, account: string) => Promise<boolean>;
};

let keytarPromise: Promise<KeytarMod | null> | null = null;

async function loadKeytar(): Promise<KeytarMod | null> {
  if (!keytarPromise) {
    keytarPromise = (async () => {
      try {
        const mod = await import("keytar");
        return mod.default ?? mod;
      } catch (err) {
        logger.warn(
          { err: String(err) },
          "keytar unavailable; using encrypted file secrets in user data dir",
        );
        return null;
      }
    })();
  }
  return keytarPromise;
}

function fileKey(): Buffer {
  const material = `${hostname()}|${userInfo().username}|news-digest-vault-v1`;
  return createHash("sha256").update(material).digest();
}

type FileSecrets = Record<string, string>;

function readFileSecrets(dataDir: string): FileSecrets {
  const path = secretsFilePath(dataDir);
  if (!existsSync(path)) return {};
  const raw = readFileSync(path);
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const data = raw.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", fileKey(), iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  return JSON.parse(plain) as FileSecrets;
}

function writeFileSecrets(dataDir: string, secrets: FileSecrets): void {
  const path = secretsFilePath(dataDir);
  mkdirSync(dirname(path), { recursive: true });
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", fileKey(), iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify(secrets), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  writeFileSync(path, Buffer.concat([iv, tag, enc]), { mode: 0o600 });
}

export type SecretStore = {
  backend: "keytar" | "file";
  get: (account: string) => Promise<string | null>;
  set: (account: string, value: string) => Promise<void>;
  del: (account: string) => Promise<void>;
};

export async function createSecretStore(dataDir: string): Promise<SecretStore> {
  const keytar = await loadKeytar();
  if (keytar) {
    return {
      backend: "keytar",
      get: (account) => keytar.getPassword(SERVICE, account),
      set: (account, value) => keytar.setPassword(SERVICE, account, value),
      del: async (account) => {
        await keytar.deletePassword(SERVICE, account);
      },
    };
  }
  return {
    backend: "file",
    get: async (account) => readFileSecrets(dataDir)[account] ?? null,
    set: async (account, value) => {
      const s = readFileSecrets(dataDir);
      s[account] = value;
      writeFileSecrets(dataDir, s);
    },
    del: async (account) => {
      const s = readFileSecrets(dataDir);
      delete s[account];
      writeFileSecrets(dataDir, s);
    },
  };
}

export const SECRET_ACCOUNTS = {
  access: ACCOUNT_ACCESS,
  refresh: ACCOUNT_REFRESH,
} as const;
