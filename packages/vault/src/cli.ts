#!/usr/bin/env node
import { Command } from "commander";
import { startVault } from "./serve.js";
import { openStore } from "./db/client.js";
import { resolveUserDataDir, dbPath } from "./paths.js";
import { createSecretStore, SECRET_ACCOUNTS } from "./auth/secrets.js";
import { setSetting, getSetting, deleteSetting, SettingKeys } from "./services/settings.js";
import { createInbox, listInboxes } from "./services/inboxes.js";
import { syncStatus } from "./sync/pull.js";
import { createVaultToken } from "./auth/tokens.js";
import { VAULT_VERSION } from "./version.js";
import { logger } from "./logger.js";

// pnpm run / exec sometimes forwards a literal "--"
if (process.argv[2] === "--") {
  process.argv.splice(2, 1);
}

const program = new Command();
program.name("vault").description("News Digest User Vault").version(VAULT_VERSION);

program
  .command("serve")
  .description("Start Vault HTTP (/v1), web UI, and /mcp")
  .option("--host <host>", "bind host", "127.0.0.1")
  .option("--port <port>", "bind port", "8787")
  .option("--data-dir <path>", "user data directory")
  .option("--i-understand", "allow non-loopback bind", false)
  .action(async (opts: { host: string; port: string; dataDir?: string; iUnderstand?: boolean }) => {
    const running = await startVault({
      host: opts.host,
      port: Number(opts.port),
      dataDir: opts.dataDir,
      iUnderstand: Boolean(opts.iUnderstand),
    });
    const shutdown = async () => {
      logger.info("shutting down");
      await running.close();
      process.exit(0);
    };
    process.on("SIGINT", () => void shutdown());
    process.on("SIGTERM", () => void shutdown());
  });

program
  .command("login")
  .description("Store Central access token (MVP token-file login)")
  .option("--token <token>", "JWT or opaque access token")
  .option("--central-url <url>", "Central base URL")
  .option("--data-dir <path>", "user data directory")
  .option("--pkce", "stub: print PKCE instructions (not fully wired)", false)
  .action(async (opts: { token?: string; centralUrl?: string; dataDir?: string; pkce?: boolean }) => {
    if (opts.pkce) {
      console.log(
        "PKCE stub: full Auth Code + PKCE opens a loopback redirect and system browser when IdP is configured. For MVP use: vault login --token <token> --central-url <url>",
      );
    }
    const token = opts.token ?? process.env.CENTRAL_ACCESS_TOKEN;
    if (!token) {
      console.error("Provide --token or CENTRAL_ACCESS_TOKEN");
      process.exit(1);
    }
    const dataDir = resolveUserDataDir(opts.dataDir);
    const store = openStore(dbPath(dataDir), dataDir);
    const secrets = await createSecretStore(dataDir);
    await secrets.set(SECRET_ACCOUNTS.access, token);
    if (opts.centralUrl) {
      setSetting(store.db, SettingKeys.centralBaseUrl, opts.centralUrl.replace(/\/$/, ""));
    } else if (!getSetting(store.db, SettingKeys.centralBaseUrl)) {
      const fallback = process.env.CENTRAL_BASE_URL ?? "http://127.0.0.1:8788";
      setSetting(store.db, SettingKeys.centralBaseUrl, fallback.replace(/\/$/, ""));
    }
    setSetting(store.db, SettingKeys.accessTokenFileHint, "1");
    console.log(`Logged in (secrets backend: ${secrets.backend}). Central: ${getSetting(store.db, SettingKeys.centralBaseUrl)}`);
    store.close();
  });

program
  .command("logout")
  .description("Clear stored Central tokens")
  .option("--data-dir <path>", "user data directory")
  .action(async (opts: { dataDir?: string }) => {
    const dataDir = resolveUserDataDir(opts.dataDir);
    const store = openStore(dbPath(dataDir), dataDir);
    const secrets = await createSecretStore(dataDir);
    await secrets.del(SECRET_ACCOUNTS.access);
    await secrets.del(SECRET_ACCOUNTS.refresh);
    deleteSetting(store.db, SettingKeys.accessTokenFileHint);
    console.log("Logged out");
    store.close();
  });

program
  .command("status")
  .description("Show login + sync status")
  .option("--data-dir <path>", "user data directory")
  .action(async (opts: { dataDir?: string }) => {
    const dataDir = resolveUserDataDir(opts.dataDir);
    const store = openStore(dbPath(dataDir), dataDir);
    const secrets = await createSecretStore(dataDir);
    const token = await secrets.get(SECRET_ACCOUNTS.access);
    const status = syncStatus(store);
    console.log(
      JSON.stringify(
        {
          version: VAULT_VERSION,
          data_dir: dataDir,
          secrets_backend: secrets.backend,
          logged_in: Boolean(token),
          central_base_url: getSetting(store.db, SettingKeys.centralBaseUrl),
          sync: status,
          inboxes: listInboxes(store.db).length,
        },
        null,
        2,
      ),
    );
    store.close();
  });

const inbox = program.command("inbox").description("Inbox management");

inbox
  .command("create")
  .description("Create an inbox")
  .requiredOption("--name <name>", "inbox name")
  .requiredOption("--tags <tags>", "comma-separated tag slugs")
  .option("--data-dir <path>", "user data directory")
  .action((opts: { name: string; tags: string; dataDir?: string }) => {
    const dataDir = resolveUserDataDir(opts.dataDir);
    const store = openStore(dbPath(dataDir), dataDir);
    const tags = opts.tags.split(",").map((t) => t.trim()).filter(Boolean);
    const created = createInbox(store.db, { name: opts.name, tags });
    console.log(JSON.stringify(created, null, 2));
    store.close();
  });

inbox
  .command("list")
  .description("List inboxes")
  .option("--data-dir <path>", "user data directory")
  .action((opts: { dataDir?: string }) => {
    const dataDir = resolveUserDataDir(opts.dataDir);
    const store = openStore(dbPath(dataDir), dataDir);
    console.log(JSON.stringify({ inboxes: listInboxes(store.db) }, null, 2));
    store.close();
  });

program
  .command("token-mint")
  .description("Mint a vault client token")
  .option("--name <name>", "token name", "cli")
  .option("--data-dir <path>", "user data directory")
  .action((opts: { name: string; dataDir?: string }) => {
    const dataDir = resolveUserDataDir(opts.dataDir);
    const store = openStore(dbPath(dataDir), dataDir);
    const minted = createVaultToken(store.db, {
      name: opts.name,
      scopes: ["read", "write:read_state", "write:inbox", "admin"],
    });
    console.log(JSON.stringify(minted, null, 2));
    store.close();
  });

program.parse();
