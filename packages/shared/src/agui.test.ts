import { describe, expect, it } from "vitest";
import { extractAgUiText, textMessageBody, validateNoteBody } from "./agui.js";

describe("validateNoteBody", () => {
  it("accepts text message stream", () => {
    const r = validateNoteBody(textMessageBody("hello"));
    expect(r.ok).toBe(true);
  });

  it("rejects missing protocol", () => {
    const r = validateNoteBody({ events: [{ type: "X" }] });
    expect(r.ok).toBe(false);
  });
});

describe("extractAgUiText", () => {
  it("joins content deltas", () => {
    const body = textMessageBody("hello world");
    expect(extractAgUiText(body)).toBe("hello world");
  });
});
