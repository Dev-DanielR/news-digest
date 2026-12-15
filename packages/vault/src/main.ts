import { startVault } from "./serve.js";

const host = process.env.VAULT_HOST ?? "127.0.0.1";
const port = Number(process.env.VAULT_PORT ?? "8787");

const running = await startVault({
  host,
  port,
  dataDir: process.env.VAULT_DATA_DIR,
  iUnderstand: process.env.VAULT_I_UNDERSTAND === "1",
});

process.on("SIGINT", () => {
  void running.close().then(() => process.exit(0));
});
