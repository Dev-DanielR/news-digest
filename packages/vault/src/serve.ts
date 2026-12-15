import { serve } from "@hono/node-server";
import { isIP } from "node:net";
import { createApp } from "./http/app.js";
import { openStore, type VaultStore } from "./db/client.js";
import { resolveUserDataDir, dbPath } from "./paths.js";
import { createSecretStore, type SecretStore } from "./auth/secrets.js";
import { startPullScheduler } from "./sync/pull.js";
import { getSetting, SettingKeys } from "./services/settings.js";
import { logger } from "./logger.js";
import { VAULT_VERSION } from "./version.js";

export type ServeOptions = {
  host?: string;
  port?: number;
  dataDir?: string;
  iUnderstand?: boolean;
};

function assertLoopback(host: string, iUnderstand: boolean): void {
  const normalized = host === "localhost" ? "127.0.0.1" : host;
  const loopback =
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized === "0:0:0:0:0:0:0:1";
  if (!loopback && !iUnderstand) {
    throw new Error(
      `Refusing to bind non-loopback host "${host}". Pass --i-understand to override (unsafe on LAN).`,
    );
  }
  if (isIP(normalized) === 0 && normalized !== "localhost" && !iUnderstand) {
    throw new Error(`Invalid or non-loopback bind host: ${host}`);
  }
}

export type RunningVault = {
  store: VaultStore;
  secrets: SecretStore;
  host: string;
  port: number;
  close: () => Promise<void>;
};

export async function startVault(opts: ServeOptions = {}): Promise<RunningVault> {
  const host = opts.host ?? "127.0.0.1";
  const port = opts.port ?? 8787;
  assertLoopback(host, Boolean(opts.iUnderstand));

  const dataDir = resolveUserDataDir(opts.dataDir);
  const store = openStore(dbPath(dataDir), dataDir);
  const secrets = await createSecretStore(dataDir);
  const app = createApp(store, secrets);

  const scheduler = startPullScheduler(store, secrets, () => {
    const n = Number(getSetting(store.db, SettingKeys.pullIntervalMs) ?? "60000");
    return Number.isFinite(n) && n > 0 ? n : 60000;
  });

  const server = serve({ fetch: app.fetch, hostname: host, port });

  logger.info({ host, port, dataDir, version: VAULT_VERSION, secrets: secrets.backend }, "vault listening");

  return {
    store,
    secrets,
    host,
    port,
    close: async () => {
      scheduler.stop();
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      store.close();
    },
  };
}
