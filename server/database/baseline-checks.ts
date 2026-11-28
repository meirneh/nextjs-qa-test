import { isDeepStrictEqual } from "node:util";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import type { ShopHubDatabase } from "./orm.ts";
import * as schema from "./schema/index.ts";
import { baselineAdmin, baselineCategories, baselineProducts } from "./baseline.ts";
import { BASELINE_VERSION } from "./baseline.ts";
import { completeBaselineInitialization } from "./system-state.ts";
import type { SystemState } from "./system-state.ts";

export function assertEmptyDomainTables(database: ShopHubDatabase, baselineOnly = false): void {
  for (const table of Object.values(schema)) {
    if (table === schema.shophubSystemState) continue;
    if (baselineOnly && (table === schema.categories || table === schema.products || table === schema.users)) continue;
    const { name } = getTableConfig(table);
    if (database.get(`SELECT 1 FROM "${name}" LIMIT 1`) !== undefined) {
      throw new Error("Seed requires empty domain tables outside the expected baseline.");
    }
  }
}

function assertExactRows<T extends { id: string }>(actual: readonly T[], expected: readonly T[]): void {
  const byId = new Map(actual.map((row) => [row.id, row]));
  if (actual.length !== expected.length || expected.some((row) => !isDeepStrictEqual(byId.get(row.id), row))) {
    throw new Error("Stored functional records differ from the expected baseline.");
  }
}

export function assertBaseline(database: ShopHubDatabase, adminEmail: string): string {
  assertEmptyDomainTables(database, true);
  assertExactRows(database.select().from(schema.categories).all(), baselineCategories);
  assertExactRows(database.select().from(schema.products).all(), baselineProducts);
  const admins = database.select().from(schema.users).all();
  if (admins.length !== 1) throw new Error("Baseline requires exactly one user.");
  const passwordHash = admins[0].passwordHash;
  assertExactRows(admins, [{ ...baselineAdmin, emailNormalized: adminEmail, passwordHash }]);
  return passwordHash;
}

export function insertBaseline(transaction: Parameters<Parameters<ShopHubDatabase["transaction"]>[0]>[0],
  expected: SystemState, adminEmail: string, passwordHash: string, completedAt: number): void {
  transaction.insert(schema.categories).values([...baselineCategories]).run();
  transaction.insert(schema.products).values([...baselineProducts]).run();
  transaction.insert(schema.users).values({ ...baselineAdmin, emailNormalized: adminEmail, passwordHash }).run();
  completeBaselineInitialization(transaction, expected, BASELINE_VERSION, completedAt);
}
