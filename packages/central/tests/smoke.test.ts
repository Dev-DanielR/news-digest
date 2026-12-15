import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { textMessageBody } from "@news-digest/shared";
import { openDb, setDbHandleForTests, type DbHandle } from "../src/db/index.js";
import { createApp } from "../src/app.js";
import * as contributorsSvc from "../src/services/contributors.js";
import * as tagsSvc from "../src/services/tags.js";
import * as notesSvc from "../src/services/notes.js";

describe("central smoke", () => {
  let handle: DbHandle;
  let app: ReturnType<typeof createApp>;
  let apiKey: string;
  let contributorId: string;

  beforeAll(async () => {
    handle = await openDb();
    setDbHandleForTests(handle);
    app = createApp(handle.db);

    const c = await contributorsSvc.createContributor(handle.db, {
      display_name: "Smoke Bot",
      kind: "llm",
    });
    contributorId = c.id;
    const key = await contributorsSvc.issueApiKey(handle.db, contributorId);
    apiKey = key.api_key;

    await tagsSvc.createTag(handle.db, {
      slug: "typescript",
      label: "TypeScript",
    });
  });

  afterAll(async () => {
    setDbHandleForTests(null);
    if (handle) await handle.close();
  });

  it("creates note via service", async () => {
    const note = await notesSvc.createNote(handle.db, contributorId, {
      title: "Hello",
      body: textMessageBody("smoke body"),
      tags: ["typescript"],
      story_ids: [],
    });
    expect(note.version).toBe(1);
    expect(note.tags).toEqual(["typescript"]);
  });

  it("rejects unknown tag", async () => {
    await expect(
      notesSvc.createNote(handle.db, contributorId, {
        title: "Nope",
        body: textMessageBody("x"),
        tags: ["does-not-exist"],
        story_ids: [],
      }),
    ).rejects.toMatchObject({ code: "TAG_NOT_FOUND" });
  });

  it("HTTP create note + sync events", async () => {
    process.env.CENTRAL_BOOTSTRAP_ADMIN_SUB = "admin-test";
    const res = await app.request("/v1/notes", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Via HTTP",
        body: textMessageBody("http note"),
        tags: ["typescript"],
      }),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.note.title).toBe("Via HTTP");

    const sync = await app.request("/v1/sync/events?tags=typescript&limit=50", {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    expect(sync.status).toBe(200);
    const syncBody = await sync.json();
    expect(syncBody.events.length).toBeGreaterThan(0);
    expect(syncBody.events[0].note).toBeTruthy();
  });

  it("admin tag create via bootstrap header", async () => {
    process.env.CENTRAL_BOOTSTRAP_ADMIN_SUB = "admin-test";
    const res = await app.request("/v1/tags", {
      method: "POST",
      headers: {
        "X-Bootstrap-Admin": "admin-test",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ slug: "security", label: "Security" }),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.tag.slug).toBe("security");
  });
});
