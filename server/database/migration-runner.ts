import path from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { PROJECT_ROOT } from "../paths/project-root.ts";
import type { ShopHubDatabase } from "./orm.ts";

// Identity, history preconditions and transaction ownership remain the caller's responsibility.
export function applyOfficialMigrations(database: ShopHubDatabase): void {
  migrate(database, { migrationsFolder: path.join(PROJECT_ROOT, "database", "migrations") });
}
