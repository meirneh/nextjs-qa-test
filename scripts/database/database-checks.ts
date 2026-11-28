import { lstatSync } from "node:fs";
import path from "node:path";
import type { MigrationMeta } from "drizzle-orm/migrator";
import { getTableConfig } from "drizzle-orm/sqlite-core";

import type { GeneralConfig } from "../../server/config/environment.ts";
import type { ShopHubDatabase } from "../../server/database/orm.ts";
import * as schema from "../../server/database/schema/index.ts";
import type { ValidatedInstanceDataPath } from "../../server/paths/instance-path-validation.ts";
import type { OperationalBundlePaths } from "../../server/paths/operational-bundle-paths.ts";
import { validateOperationalDirectory } from "../../server/paths/operational-directory-management.ts";
import { PROJECT_ROOT } from "../../server/paths/project-root.ts";

// Shared preconditions for the two explicit database operations; no lifecycle side effects.
export function assertConfiguredInstancePath(config: GeneralConfig, instance: ValidatedInstanceDataPath): void {
  const reservedRoot = path.join(PROJECT_ROOT, ".shophub");
  const relative = path.relative(reservedRoot, instance.absolutePath);
  if (
    relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative) &&
    path.relative(path.join(reservedRoot, "instances", config.environment, config.instanceId), instance.absolutePath) !== ""
  ) {
    throw new Error("The reserved instance path does not match the configured identity.");
  }
}

export function entryExists(file: string): boolean {
  try {
    lstatSync(file);
    return true;
  } catch (error) {
    if (error !== null && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return false;
    }
    throw new Error("An operational filesystem entry could not be inspected.");
  }
}

export function rejectMaintenance(instance: ValidatedInstanceDataPath, paths: OperationalBundlePaths): void {
  if (entryExists(paths.stateDir)) {
    validateOperationalDirectory(instance, "state");
    if (entryExists(paths.maintenanceMarkerFile)) {
      throw new Error("Migration is blocked by a maintenance marker.");
    }
  }
}

export function assertOfficialMigrations(migrations: MigrationMeta[]): void {
  if (migrations.length === 0) throw new Error("No official migrations were found.");
  let previous = -1;
  for (const migration of migrations) {
    if (
      !Number.isSafeInteger(migration.folderMillis) || migration.folderMillis <= previous ||
      !/^[0-9a-f]{64}$/.test(migration.hash)
    ) {
      throw new Error("The official migration journal is inconsistent.");
    }
    previous = migration.folderMillis;
  }
}

export function assertHistory(database: ShopHubDatabase, migrations: MigrationMeta[]): void {
  const rows = database.all<{ hash: string; created_at: number }>(
    'SELECT hash, created_at FROM "__drizzle_migrations" ORDER BY created_at',
  );
  // Existing instances must match the complete approved history, not just its last date.
  if (rows.length !== migrations.length || rows.some((row, index) =>
    row.hash !== migrations[index].hash || row.created_at !== migrations[index].folderMillis
  )) {
    throw new Error("Migration history is missing, pending, newer or incompatible.");
  }
}

export function assertSchema(database: ShopHubDatabase): void {
  const tables = Object.values(schema).map((table) => getTableConfig(table));
  const actual = database.all<{ name: string }>(
    "SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
  );
  const expectedNames = new Set([...tables.map((table) => table.name), "__drizzle_migrations"]);
  if (actual.length !== expectedNames.size || actual.some((table) => !expectedNames.has(table.name))) {
    throw new Error("The database table set is incompatible.");
  }
  for (const table of tables) {
    const columns = database.all<{ name: string; type: string; required: number; pk: number }>(
      // Names originate exclusively from the compiled schema, not external inputs.
      `SELECT name, type, "notnull" AS required, pk FROM pragma_table_info('${table.name}')`,
    );
    const primary = table.primaryKeys.flatMap((key) => key.columns.map((column) => column.name));
    if (columns.length !== table.columns.length || table.columns.some((column, index) => {
      const stored = columns[index];
      return stored.name !== column.name || stored.type.toLowerCase() !== column.getSQLType().toLowerCase() ||
        stored.required !== Number(column.notNull) ||
        (stored.pk > 0) !== (column.primary || primary.includes(column.name));
    })) {
      throw new Error("The database column layout is incompatible.");
    }
  }
}
