export type VaultNote = {
  id: string;
  title: string;
  body: unknown;
  status: string;
  version: number;
  tags?: string[];
  story_ids?: string[];
  read_at?: string | null;
};

export class VaultClient {
  constructor(
    private baseUrl: string,
    private token: string,
  ) {}

  private async req<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`${res.status} ${path}: ${text}`);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  listInboxes() {
    return this.req<{ inboxes: { id: string; name: string; tags: string[] }[] }>(
      "/v1/inboxes",
    );
  }

  listNotes(inboxId: string, unreadOnly = false) {
    const q = new URLSearchParams();
    if (unreadOnly) q.set("unread", "true");
    q.set("include_retracted", "true");
    return this.req<{ notes: VaultNote[] }>(
      `/v1/inboxes/${encodeURIComponent(inboxId)}/notes?${q}`,
    );
  }

  catchupUnread(inboxId: string) {
    return this.req<{ notes: VaultNote[] }>(
      `/v1/catchup/unread?inbox_id=${encodeURIComponent(inboxId)}&include_retracted=false`,
    );
  }

  catchupStories(inboxId: string) {
    return this.req<{
      stories: { story: { id: string; title: string; summary?: string | null }; new_notes: VaultNote[] }[];
    }>(`/v1/catchup/stories?inbox_id=${encodeURIComponent(inboxId)}`);
  }

  getNote(id: string) {
    return this.req<{ note: VaultNote }>(`/v1/notes/${encodeURIComponent(id)}`);
  }

  markRead(id: string, read: boolean) {
    return this.req(`/v1/notes/${encodeURIComponent(id)}/read`, {
      method: "POST",
      body: JSON.stringify({ read }),
    });
  }

  pull() {
    return this.req("/v1/sync/pull", { method: "POST" });
  }

  syncStatus() {
    return this.req<{
      last_pull_at?: string | null;
      last_error?: string | null;
    }>("/v1/sync/status");
  }
}

export function extractNoteText(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const events = (body as { events?: unknown }).events;
  if (!Array.isArray(events)) return JSON.stringify(body, null, 2);
  const parts: string[] = [];
  for (const ev of events) {
    if (!ev || typeof ev !== "object") continue;
    const type = String((ev as { type?: string }).type ?? "");
    const delta = (ev as { delta?: unknown; content?: unknown }).delta
      ?? (ev as { content?: unknown }).content;
    if (typeof delta === "string" && type.includes("TEXT_MESSAGE")) {
      parts.push(delta);
    }
  }
  return parts.join("") || JSON.stringify(body, null, 2);
}
