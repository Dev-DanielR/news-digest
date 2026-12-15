import { extractAgUiText, type NoteBody } from "@news-digest/shared";
import type { VaultStore } from "../db/client.js";
import type { SecretStore } from "../auth/secrets.js";
import { listInboxes } from "../services/inboxes.js";
import { getNote, listInboxNotes } from "../services/notes.js";
import { markNoteRead } from "../services/read.js";
import { catchupUnread, catchupStories } from "../services/catchup.js";
import { pullFromCentral } from "../sync/pull.js";

export type ToolDef = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export const TOOL_DEFS: ToolDef[] = [
  {
    name: "news_summarize_unread",
    description: "Return digests of unread notes (host LLM summarizes). Excludes retracted by default.",
    inputSchema: {
      type: "object",
      properties: {
        inbox_id: { type: "string" },
        limit: { type: "number" },
        max_chars: { type: "number" },
      },
    },
  },
  {
    name: "news_story_catchup",
    description: "What changed on stories since last read.",
    inputSchema: {
      type: "object",
      properties: {
        inbox_id: { type: "string" },
        story_id: { type: "string" },
        limit: { type: "number" },
      },
    },
  },
  {
    name: "news_list_notes",
    description: "List notes in an inbox.",
    inputSchema: {
      type: "object",
      properties: {
        inbox_id: { type: "string" },
        unread_only: { type: "boolean" },
        include_retracted: { type: "boolean" },
        limit: { type: "number" },
        cursor: { type: "string" },
      },
      required: ["inbox_id"],
    },
  },
  {
    name: "news_get_note",
    description: "Fetch one note by id (includes retracted).",
    inputSchema: {
      type: "object",
      properties: { note_id: { type: "string" } },
      required: ["note_id"],
    },
  },
  {
    name: "news_mark_read",
    description: "Mark a note read or unread.",
    inputSchema: {
      type: "object",
      properties: {
        note_id: { type: "string" },
        read: { type: "boolean" },
      },
      required: ["note_id", "read"],
    },
  },
  {
    name: "news_pull",
    description: "Trigger Vault pull from Central.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "news_list_inboxes",
    description: "List Vault inboxes.",
    inputSchema: { type: "object", properties: {} },
  },
];

function textResult(text: string) {
  return { content: [{ type: "text" as const, text }] };
}

export async function callTool(
  store: VaultStore,
  secrets: SecretStore,
  name: string,
  args: Record<string, unknown>,
): Promise<{ content: Array<{ type: "text"; text: string }>; isError?: boolean }> {
  try {
    switch (name) {
      case "news_list_inboxes": {
        return textResult(JSON.stringify({ inboxes: listInboxes(store.db) }, null, 2));
      }
      case "news_pull": {
        const result = await pullFromCentral(store, secrets);
        return textResult(JSON.stringify(result, null, 2));
      }
      case "news_get_note": {
        const note = getNote(store.db, String(args.note_id ?? ""));
        if (!note) return { ...textResult("NOTE_NOT_FOUND"), isError: true };
        const excerpt = extractAgUiText(note.body as NoteBody, Number(args.max_chars ?? 8000));
        return textResult(
          JSON.stringify({ ...note, body_text: excerpt, body: note.body }, null, 2),
        );
      }
      case "news_mark_read": {
        const ok = markNoteRead(store.db, String(args.note_id), Boolean(args.read));
        if (!ok) return { ...textResult("NOTE_NOT_FOUND"), isError: true };
        return textResult(JSON.stringify({ ok: true }));
      }
      case "news_list_notes": {
        const inboxId = String(args.inbox_id ?? "");
        const result = listInboxNotes(store.db, inboxId, {
          unread: Boolean(args.unread_only),
          includeRetracted: args.include_retracted !== false,
          limit: args.limit !== undefined ? Number(args.limit) : undefined,
          cursor: args.cursor !== undefined ? String(args.cursor) : undefined,
        });
        return textResult(JSON.stringify(result, null, 2));
      }
      case "news_summarize_unread": {
        const maxChars = Number(args.max_chars ?? 4000);
        const notes = catchupUnread(store.db, {
          inboxId: args.inbox_id ? String(args.inbox_id) : undefined,
          includeRetracted: false,
          limit: args.limit !== undefined ? Number(args.limit) : 20,
        });
        const digests = notes.map((n) => ({
          id: n.id,
          title: n.title,
          status: n.status,
          tags: n.tags,
          text: extractAgUiText(n.body as NoteBody, maxChars),
        }));
        return textResult(JSON.stringify({ digests }, null, 2));
      }
      case "news_story_catchup": {
        const result = catchupStories(store.db, {
          inboxId: args.inbox_id ? String(args.inbox_id) : undefined,
          storyId: args.story_id ? String(args.story_id) : undefined,
          limit: args.limit !== undefined ? Number(args.limit) : undefined,
        });
        const shaped = result.stories.map((s) => ({
          story: s.story,
          new_notes: s.new_notes.map((n) => ({
            id: n.id,
            title: n.title,
            text: extractAgUiText(n.body as NoteBody, 2000),
            version_at: n.version_at,
          })),
        }));
        return textResult(JSON.stringify({ stories: shaped }, null, 2));
      }
      default:
        return { ...textResult(`Unknown tool: ${name}`), isError: true };
    }
  } catch (err) {
    return {
      ...textResult(err instanceof Error ? err.message : String(err)),
      isError: true,
    };
  }
}
