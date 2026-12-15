import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";
import { applyMigrations } from "./migrate.js";

export type Db = ReturnType<typeof drizzlePglite<typeof schema>> | ReturnType<
  typeof drizzlePg<typeof schema>
>;

export type DbHandle = {
  db: Db;
  close: () => Promise<void>;
  kind: "pglite" | "postgres";
};

let singleton: DbHandle | null = null;

export async function openDb(opts?: {
  databaseUrl?: string;
  dataDir?: string;
}): Promise<DbHandle> {
  const databaseUrl = opts?.databaseUrl ?? process.env.DATABASE_URL;
  if (databaseUrl) {
    const client = postgres(databaseUrl, { max: 10 });
    const db = drizzlePg(client, { schema });
    await applyMigrations(db);
    return {
      db,
      kind: "postgres",
      close: async () => {
        await client.end({ timeout: 5 });
      },
    };
  }

  const dataDir = opts?.dataDir ?? process.env.PGLITE_DATA_DIR;
  const client = dataDir ? new PGlite(dataDir) : new PGlite();
  await client.waitReady;
  const db = drizzlePglite(client, { schema });
  await applyMigrations(db);
  return {
    db,
    kind: "pglite",
    close: async () => {
      await client.close();
    },
  };
}

export async function getDb(): Promise<Db> {
  if (!singleton) {
    singleton = await openDb();
  }
  return singleton.db;
}

export async function getDbHandle(): Promise<DbHandle> {
  if (!singleton) {
    singleton = await openDb();
  }
  return singleton;
}

export function setDbHandleForTests(handle: DbHandle | null): void {
  singleton = handle;
}

export { schema };
