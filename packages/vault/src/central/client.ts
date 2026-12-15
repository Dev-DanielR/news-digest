import type { MetaSyncEvent, Note, NoteSyncEvent, Story, Tag } from "@news-digest/shared";
import { logger } from "../logger.js";

export type CentralClientOptions = {
  baseUrl: string;
  accessToken: string;
};

export type SnapshotResponse = {
  notes: Note[];
  tags: Tag[];
  stories: Story[];
  note_events_cursor: string;
  meta_events_cursor: string;
};

export type EventsResponse = {
  events: Array<NoteSyncEvent & { cursor?: string }>;
  next_cursor: string | null;
  has_more: boolean;
};

export type MetaResponse = {
  events: Array<MetaSyncEvent & { cursor?: string }>;
  next_cursor: string | null;
  has_more: boolean;
};

export class CentralClient {
  constructor(private opts: CentralClientOptions) {}

  private url(path: string, query?: Record<string, string | undefined>): string {
    const u = new URL(path, this.opts.baseUrl.endsWith("/") ? this.opts.baseUrl : `${this.opts.baseUrl}/`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== "") u.searchParams.set(k, v);
      }
    }
    return u.toString();
  }

  private async fetchJson<T>(path: string, query?: Record<string, string | undefined>): Promise<{
    data: T;
    requestId: string | null;
  }> {
    const res = await fetch(this.url(path, query), {
      headers: {
        Authorization: `Bearer ${this.opts.accessToken}`,
        Accept: "application/json",
      },
    });
    const requestId = res.headers.get("x-request-id");
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      logger.warn({ status: res.status, path, requestId, text: text.slice(0, 200) }, "central request failed");
      throw new Error(`Central ${path} failed: ${res.status} ${text.slice(0, 200)}`);
    }
    return { data: (await res.json()) as T, requestId };
  }

  snapshot(tags: string[]): Promise<{ data: SnapshotResponse; requestId: string | null }> {
    return this.fetchJson<SnapshotResponse>("v1/sync/snapshot", { tags: tags.join(",") });
  }

  events(opts: {
    cursor?: string | null;
    tags: string[];
    limit?: number;
  }): Promise<{ data: EventsResponse; requestId: string | null }> {
    return this.fetchJson<EventsResponse>("v1/sync/events", {
      cursor: opts.cursor ?? undefined,
      tags: opts.tags.join(","),
      limit: String(opts.limit ?? 100),
    });
  }

  meta(opts: {
    cursor?: string | null;
    tags: string[];
    knownStoryIds?: string[];
    limit?: number;
  }): Promise<{ data: MetaResponse; requestId: string | null }> {
    return this.fetchJson<MetaResponse>("v1/sync/meta", {
      cursor: opts.cursor ?? undefined,
      tags: opts.tags.join(","),
      known_story_ids: opts.knownStoryIds?.join(","),
      limit: String(opts.limit ?? 100),
    });
  }

  async getStory(id: string): Promise<Story | null> {
    try {
      const { data } = await this.fetchJson<{ story: Story } | Story>(`v1/stories/${id}`);
      if (data && typeof data === "object" && "story" in data) return (data as { story: Story }).story;
      return data as Story;
    } catch {
      return null;
    }
  }

  listTags(): Promise<{ data: { tags: Tag[] }; requestId: string | null }> {
    return this.fetchJson<{ tags: Tag[] }>("v1/tags");
  }
}
