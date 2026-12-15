import { z } from "zod";

export const BODY_MAX_BYTES = 256 * 1024;
export const TITLE_MAX_CHARS = 500;
export const TAGS_MAX = 32;

export const AgUiEventSchema = z
  .object({
    type: z.string().min(1),
  })
  .passthrough();

export const NoteBodySchema = z.object({
  protocol: z.literal("ag-ui"),
  protocol_version: z.literal("1.0"),
  events: z.array(AgUiEventSchema).min(1),
});

export type NoteBody = z.infer<typeof NoteBodySchema>;
export type AgUiEvent = z.infer<typeof AgUiEventSchema>;

export function validateNoteBody(body: unknown): {
  ok: true;
  body: NoteBody;
} | {
  ok: false;
  code: "INVALID_NOTE_BODY" | "NOTE_TOO_LARGE";
  message: string;
} {
  const size = Buffer.byteLength(JSON.stringify(body ?? null), "utf8");
  if (size > BODY_MAX_BYTES) {
    return {
      ok: false,
      code: "NOTE_TOO_LARGE",
      message: `Note body exceeds ${BODY_MAX_BYTES} bytes`,
    };
  }
  const parsed = NoteBodySchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      code: "INVALID_NOTE_BODY",
      message: parsed.error.issues.map((i) => i.message).join("; "),
    };
  }
  return { ok: true, body: parsed.data };
}

/** Extract plain text from AG-UI events for digests / summarize. */
export function extractAgUiText(body: NoteBody, maxChars = 8000): string {
  const parts: string[] = [];
  let remaining = maxChars;

  const push = (s: string) => {
    if (!s || remaining <= 0) return;
    const slice = s.slice(0, remaining);
    parts.push(slice);
    remaining -= slice.length;
  };

  for (const ev of body.events) {
    if (remaining <= 0) break;
    const type = String(ev.type);
    const rec = ev as Record<string, unknown>;

    if (
      type === "TEXT_MESSAGE_CONTENT" ||
      type === "TEXT_MESSAGE_CHUNK" ||
      type.includes("TEXT_MESSAGE")
    ) {
      const delta = rec.delta ?? rec.content;
      if (typeof delta === "string") push(delta);
      continue;
    }

    if (type === "MESSAGES_SNAPSHOT" || type === "messages_snapshot") {
      const messages = rec.messages;
      if (Array.isArray(messages)) {
        for (const m of messages) {
          if (remaining <= 0) break;
          if (m && typeof m === "object") {
            const content = (m as { content?: unknown }).content;
            if (typeof content === "string") push(content);
            else if (Array.isArray(content)) {
              for (const c of content) {
                if (c && typeof c === "object" && typeof (c as { text?: string }).text === "string") {
                  push((c as { text: string }).text);
                }
              }
            }
          }
        }
      }
    }
  }

  return parts.join("").trim();
}

export function textMessageBody(text: string): NoteBody {
  const id = "msg_1";
  return {
    protocol: "ag-ui",
    protocol_version: "1.0",
    events: [
      { type: "TEXT_MESSAGE_START", messageId: id, role: "assistant" },
      { type: "TEXT_MESSAGE_CONTENT", messageId: id, delta: text },
      { type: "TEXT_MESSAGE_END", messageId: id },
    ],
  };
}
