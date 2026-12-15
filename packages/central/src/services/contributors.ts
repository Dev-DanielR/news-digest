import { eq } from "drizzle-orm";
import { newId } from "@news-digest/shared";
import type { Db } from "../db/index.js";
import { contributors } from "../db/schema.js";
import { generateApiKey } from "../lib/hash.js";
import { AppError, ErrorCodes } from "../http.js";
import { serializeContributor } from "./serialize.js";

export async function listContributors(db: Db) {
  const rows = await db.select().from(contributors);
  return rows.map(serializeContributor);
}

export async function createContributor(
  db: Db,
  input: {
    display_name: string;
    kind?: "human" | "llm";
    oidc_sub?: string | null;
    is_admin?: boolean;
  },
) {
  const id = newId();
  const [row] = await db
    .insert(contributors)
    .values({
      id,
      displayName: input.display_name,
      kind: input.kind ?? "human",
      oidcSub: input.oidc_sub ?? null,
      isAdmin: input.is_admin ?? false,
    })
    .returning();
  if (!row) throw new AppError(ErrorCodes.INTERNAL, "Failed to create contributor");
  return serializeContributor(row);
}

export async function issueApiKey(db: Db, contributorId: string) {
  const [existing] = await db
    .select()
    .from(contributors)
    .where(eq(contributors.id, contributorId))
    .limit(1);
  if (!existing) {
    throw new AppError(ErrorCodes.VALIDATION_ERROR, "Contributor not found", 404);
  }
  const key = generateApiKey();
  await db
    .update(contributors)
    .set({ apiKeyHash: key.hash })
    .where(eq(contributors.id, contributorId));
  return { api_key: key.apiKey, prefix: key.prefix };
}

export async function clearApiKey(db: Db, contributorId: string) {
  const [existing] = await db
    .select()
    .from(contributors)
    .where(eq(contributors.id, contributorId))
    .limit(1);
  if (!existing) {
    throw new AppError(ErrorCodes.VALIDATION_ERROR, "Contributor not found", 404);
  }
  await db
    .update(contributors)
    .set({ apiKeyHash: null })
    .where(eq(contributors.id, contributorId));
}

export async function setDisabled(
  db: Db,
  contributorId: string,
  disabled: boolean,
) {
  const [existing] = await db
    .select()
    .from(contributors)
    .where(eq(contributors.id, contributorId))
    .limit(1);
  if (!existing) {
    throw new AppError(ErrorCodes.VALIDATION_ERROR, "Contributor not found", 404);
  }
  const [row] = await db
    .update(contributors)
    .set({ disabledAt: disabled ? new Date() : null })
    .where(eq(contributors.id, contributorId))
    .returning();
  if (!row) throw new AppError(ErrorCodes.INTERNAL, "Update failed");
  return serializeContributor(row);
}
