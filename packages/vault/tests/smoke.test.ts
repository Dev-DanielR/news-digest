import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { textMessageBody, newId } from "@news-digest/shared";
import { openStore, type VaultStore } from "../src/db/client.js";
import { createVaultToken, validateBearer } from "../src/auth/tokens.js";
import { createInbox, listInboxes } from "../src/services/inboxes.js";
import { getNote, listInboxNotes } from "../src/services/notes.js";
import { applyLocalNote, applyNoteEvent } from "../src/sync/apply.js";
import { createApp } from "../src/http/app.js";
import type { SecretStore } from "../src/auth/secrets.js";
import type { NoteSyncEvent } from "@news-digest/shared";

function memSecrets(): SecretStore {
  const map = new Map<string, string>();
  return {
    backend: "file",
    get: async (k) => map.get(k) ?? null,
    set: async (k, v) => {
      map.set(k, v);
    },
    del: async (k) => {
      map.delete(k);
    },
  };
}

describe("vault smoke", () => {
  const dirs: string[] = [];
  let store: VaultStore | null = null;

  afterEach(() => {
    store?.close();
    store = null;
    for (const d of dirs.splice(0)) {
      try {
        rmSync(d, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  });

  function freshStore(): VaultStore {
    const dir = mkdtempSync(join(tmpdir(), "nd-vault-"));
    dirs.push(dir);
    store = openStore(join(dir, "vault.sqlite"), dir);
    return store;
  }

  it("creates inbox, mints token, applies note cache without Central", async () => {
    const s = freshStore();
    const inbox = createInbox(s.db, { name: "Security", tags: ["security", "typescript"] });
    expect(inbox.tags).toEqual(["security", "typescript"]);
    expect(listInboxes(s.db)).toHaveLength(1);

    const minted = createVaultToken(s.db, {
      name: "test",
      scopes: ["read", "write:read_state", "admin"],
    });
    expect(minted.token.startsWith("ndv_")).toBe(true);
    const auth = validateBearer(s.db, `Bearer ${minted.token}`);
    expect(auth.ok).toBe(true);

    const noteId = newId();
    const note = {
      id: noteId,
      contributor_id: newId(),
      title: "Outage update",
      body: textMessageBody("Systems recovering"),
      status: "active" as const,
      version: 1,
      version_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
      retraction_reason: null,
      tags: ["security"],
      story_ids: [] as string[],
    };
    applyLocalNote(s.db, note);

    const listed = listInboxNotes(s.db, inbox.id);
    expect(listed.notes).toHaveLength(1);
    expect(listed.notes[0]?.title).toBe("Outage update");
    expect(getNote(s.db, noteId)?.tags).toContain("security");

    const retag: NoteSyncEvent = {
      id: 2,
      note_id: noteId,
      version: 2,
      event_type: "retag",
      tag_slugs_before: ["security"],
      tag_slugs_after: ["unrelated"],
      created_at: new Date().toISOString(),
      note: { ...note, version: 2, tags: ["unrelated"], version_at: new Date().toISOString() },
    };
    expect(applyNoteEvent(s.db, retag)).toBe(true);
    const after = listInboxNotes(s.db, inbox.id);
    expect(after.notes).toHaveLength(0);

    const secrets = memSecrets();
    const app = createApp(s, secrets);
    const health = await app.request("/v1/health");
    expect(health.status).toBe(200);
    const healthBody = await health.json();
    expect(healthBody.ok).toBe(true);

    const unauth = await app.request("/v1/inboxes");
    expect(unauth.status).toBe(401);

    const ok = await app.request("/v1/inboxes", {
      headers: { Authorization: `Bearer ${minted.token}` },
    });
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body.inboxes).toHaveLength(1);

    const mcp = await app.request("/mcp", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${minted.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });
    expect(mcp.status).toBe(200);
    const mcpBody = await mcp.json();
    expect(mcpBody.result.tools.some((t: { name: string }) => t.name === "news_list_inboxes")).toBe(
      true,
    );
  });

  it("bootstraps first token then rejects second bootstrap", async () => {
    const s = freshStore();
    const secrets = memSecrets();
    const app = createApp(s, secrets);

    const status = await app.request("/v1/tokens/bootstrap-status");
    expect(status.status).toBe(200);
    expect((await status.json()).needs_bootstrap).toBe(true);

    const boot = await app.request("/v1/tokens/bootstrap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "web" }),
    });
    expect(boot.status).toBe(201);
    const minted = await boot.json();
    expect(minted.token.startsWith("ndv_")).toBe(true);

    const again = await app.request("/v1/tokens/bootstrap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "web2" }),
    });
    expect(again.status).toBe(403);

    const ui = await app.request("/");
    expect(ui.status).toBe(200);
    const html = await ui.text();
    expect(html).toContain("Bootstrap first token");
    expect(html).toContain("Pull from Central and refresh");
    expect(html).toContain('id="refreshStories"');
    expect(html).toContain("Manage inboxes");
    expect(html).toContain("Manage tokens");
    expect(html).toContain('id="viewTokens"');
    expect(html).toContain("Connection");
    expect(html).toContain('id="inboxSearch"');
    expect(html).toContain('id="inboxCreateBtn"');
    expect(html).toContain('id="tokenSearch"');
    expect(html).toContain('id="tokenCreateBtn"');
    expect(html).toContain("mgmt-shell");
    expect(html).not.toContain('id="viewTags"');
    expect(html).not.toContain('id="sec-tokens"');
    expect(html).not.toContain('id="sec-sync"');
    expect(html).not.toContain('id="createInbox"');
    expect(html).not.toContain('id="inboxEdit"');

    const sync = await app.request("/v1/sync/status", {
      headers: { Authorization: `Bearer ${minted.token}` },
    });
    expect(sync.status).toBe(200);
    const syncBody = await sync.json();
    expect(syncBody).toHaveProperty("logged_in");
    expect(syncBody).toHaveProperty("central_base_url");
    expect(syncBody).toHaveProperty("has_inbox_tags");
  });
});
