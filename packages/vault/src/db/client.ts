import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema.js";
import { migrate } from "./migrate.js";

export type VaultDb = BetterSQLite3Database<typeof schema>;

export type VaultStore = {
  db: VaultDb;
  sqlite: Database.Database;
  dataDir: string;
  close: () => void;
};

export function openStore(dbFile: string, dataDir: string): VaultStore {
  const sqlite = new Database(dbFile);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  migrate(sqlite);
  const db = drizzle(sqlite, { schema });
  return {
    db,
    sqlite,
    dataDir,
    close: () => sqlite.close(),
  };
}
