import { ulid } from "ulid";

export const TagSlugSchema = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function newId(): string {
  return ulid();
}

export function isUlid(s: string): boolean {
  return /^[0-9A-HJKMNP-TV-Z]{26}$/i.test(s);
}
