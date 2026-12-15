import type { VaultStore } from "../db/client.js";
import type { SecretStore } from "../auth/secrets.js";

export type AppVars = {
  store: VaultStore;
  secrets: SecretStore;
  tokenId?: string;
  scopes?: string[];
};

export type Env = {
  Variables: AppVars;
};
