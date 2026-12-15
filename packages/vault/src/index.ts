export { startVault } from "./serve.js";
export { openStore } from "./db/client.js";
export { createApp } from "./http/app.js";
export { applyLocalNote, applyNoteEvent, recomputeMembership } from "./sync/apply.js";
export { createVaultToken, validateBearer } from "./auth/tokens.js";
export { VAULT_VERSION } from "./version.js";
