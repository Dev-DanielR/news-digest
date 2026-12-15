import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function generateApiKey(): { apiKey: string; prefix: string; hash: string } {
  const raw = randomBytes(32).toString("base64url");
  const apiKey = `ndc_${raw}`;
  return {
    apiKey,
    prefix: apiKey.slice(0, 12),
    hash: sha256Hex(apiKey),
  };
}

export function safeEqualHex(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a, "utf8");
    const bb = Buffer.from(b, "utf8");
    if (ba.length !== bb.length) return false;
    return timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}
