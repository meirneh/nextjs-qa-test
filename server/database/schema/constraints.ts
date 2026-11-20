import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";

const MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER;
const MAX_TIMESTAMP_MS = 8_640_000_000_000_000;

export function identifierCheck(column: AnySQLiteColumn): SQL {
  return sql`(
    typeof(${column}) = 'text'
    AND instr(${column}, char(0)) = 0
    AND length(${column}) BETWEEN 1 AND 128
    AND ${column} NOT GLOB '*[^a-zA-Z0-9_-]*'
  )`;
}

export function instanceIdCheck(column: AnySQLiteColumn): SQL {
  return sql`(
    typeof(${column}) = 'text'
    AND instr(${column}, char(0)) = 0
    AND length(${column}) BETWEEN 1 AND 63
    AND ${column} NOT GLOB '*[^a-z0-9-]*'
    AND ${column} NOT GLOB '-*'
    AND ${column} NOT GLOB '*-'
    AND ${column} NOT GLOB '*--*'
    AND ${column} NOT IN ('con', 'prn', 'aux', 'nul')
    AND ${column} NOT GLOB 'com[1-9]'
    AND ${column} NOT GLOB 'lpt[1-9]'
  )`;
}

export function requiredTextCheck(column: AnySQLiteColumn): SQL {
  return sql`(
    typeof(${column}) = 'text'
    AND instr(${column}, char(0)) = 0
    AND length(trim(${column})) > 0
  )`;
}

export function boundedTextCheck(
  column: AnySQLiteColumn,
  minLength: number,
  maxLength: number,
): SQL {
  return sql`(
    (${requiredTextCheck(column)})
    AND length(${column}) BETWEEN ${minLength} AND ${maxLength}
  )`.inlineParams();
}

export function integerRangeCheck(column: AnySQLiteColumn, min: number, max: number): SQL {
  return sql`(
    typeof(${column}) = 'integer'
    AND ${column} >= ${min}
    AND ${column} <= ${max}
  )`.inlineParams();
}

export function nonNegativeIntegerCheck(column: AnySQLiteColumn): SQL {
  return integerRangeCheck(column, 0, MAX_SAFE_INTEGER);
}

export function positiveIntegerCheck(column: AnySQLiteColumn): SQL {
  return integerRangeCheck(column, 1, MAX_SAFE_INTEGER);
}

export function timestampCheck(column: AnySQLiteColumn): SQL {
  return integerRangeCheck(column, 0, MAX_TIMESTAMP_MS);
}

export function hexHashCheck(column: AnySQLiteColumn): SQL {
  return sql`(
    typeof(${column}) = 'text'
    AND instr(${column}, char(0)) = 0
    AND length(${column}) = 64
    AND ${column} NOT GLOB '*[^0-9a-f]*'
  )`;
}

export function nullableCheck(column: AnySQLiteColumn, constraint: SQL): SQL {
  return sql`(${column} IS NULL OR (${constraint}))`;
}
