import { drizzle } from "drizzle-orm/better-sqlite3";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";

import { getDatabaseConnection } from "./connection.ts";
import type { DatabaseOpeningMode } from "./connection.ts";
import * as schema from "./schema/index.ts";

export type ShopHubDatabase = BetterSQLite3Database<typeof schema>;

export function getDatabase(mode?: DatabaseOpeningMode): ShopHubDatabase {
  const connection = getDatabaseConnection(mode);
  return drizzle(connection, { schema });
}
