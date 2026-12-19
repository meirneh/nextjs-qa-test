import "server-only";

import { randomUUID } from "node:crypto";

import { getDatabase } from "../../database/index.ts";
import { createRepositoryReadContext } from "../../database/repository-context.ts";
import type { ReadContext } from "../../database/repository-context.ts";
import { ApplicationError } from "../../http/application-error.ts";
import { pageResponse, paginationWindow } from "../../http/pagination.ts";
import type { Page } from "../../http/pagination.ts";
import { enforceAuthorizationBoundary, operationSecurity } from "../../http/security-boundary.ts";
import { executeRetryableServiceTransaction } from "../../services/service-transaction.ts";
import type { SafeTransactionRetryPolicy } from "../../services/service-transaction.ts";
import { requireAdministratorSession } from "../identity/session.service.ts";
import type { SessionActorContext } from "../identity/session.service.ts";
import { toCategoryAdmin, toCategoryPublic } from "./category.dto.ts";
import type { CategoryAdmin, CategoryPublic, CreateCategory, UpdateCategory } from "./category.dto.ts";
import {
  archiveCategory as archiveRecord, countCategories, deleteCategory as deleteRecord,
  findCategory, getCategoryDependencies, insertCategory,
  listCategories as listRecords, renameCategory,
} from "./category.repository.ts";
import type { CategoryRecord } from "./category.repository.ts";
import { validateCategoryId, validateCategoryInput } from "./category.validation.ts";
import type { CategoryListQuery } from "./category.validation.ts";

// Callbacks contain only transactional work; each retry starts fresh after rollback.
const retryPolicy: SafeTransactionRetryPolicy = {
  safeToRepeat: true, delaysMilliseconds: [25, 75], retryAfterSeconds: 1,
};

function requireCategory(context: ReadContext, id: string): CategoryRecord {
  const record = findCategory(context, { id });
  if (record === undefined) {
    throw new ApplicationError({ status: 404, code: "NOT_FOUND", publicDetail: "Category not found." });
  }
  return record;
}

function assertUniqueName(context: ReadContext, nameKey: string, id?: string): void {
  const existing = findCategory(context, { nameKey });
  if (existing !== undefined && existing.id !== id) {
    throw new ApplicationError({ status: 409, code: "CATEGORY_NAME_CONFLICT", publicDetail: "A category with this name already exists." });
  }
}

function readCategoryPage(query: CategoryListQuery): Page<CategoryRecord> {
  const window = paginationWindow(query);
  const context = createRepositoryReadContext(getDatabase());
  const items = listRecords(context, { visibility: query.visibility, sort: query.sort, window });
  return pageResponse(items, query, countCategories(context, { visibility: query.visibility }));
}

export function listCategories(query: CategoryListQuery): Page<CategoryPublic> {
  enforceAuthorizationBoundary(query.visibility === "ACTIVE" ? operationSecurity.public : operationSecurity.administrative);
  const page = readCategoryPage(query);
  return { ...page, items: page.items.map(toCategoryPublic) };
}

export function getCategory(categoryId: string): CategoryPublic {
  const id = validateCategoryId(categoryId);
  const record = requireCategory(createRepositoryReadContext(getDatabase()), id);
  if (record.archivedAt !== null) {
    throw new ApplicationError({ status: 404, code: "NOT_FOUND", publicDetail: "Category not found." });
  }
  return toCategoryPublic(record);
}

// Internal business functions are server-only; HTTP callers must enforce the security boundary.
export function listCategoriesAdmin(query: CategoryListQuery): Page<CategoryAdmin> {
  const page = readCategoryPage(query);
  return { ...page, items: page.items.map(toCategoryAdmin) };
}

export function getCategoryAdmin(categoryId: string): CategoryAdmin {
  const id = validateCategoryId(categoryId);
  return toCategoryAdmin(requireCategory(createRepositoryReadContext(getDatabase()), id));
}

export async function createCategory(
  actor: SessionActorContext,
  input: CreateCategory,
): Promise<CategoryAdmin> {
  const values = validateCategoryInput(input);
  const id = randomUUID();
  const record = await executeRetryableServiceTransaction(getDatabase(), { behavior: "immediate" }, retryPolicy, (context) => {
    requireAdministratorSession(context, actor);
    assertUniqueName(context, values.nameKey);
    return insertCategory(context, { id, ...values, at: Date.now() });
  });
  return toCategoryAdmin(record);
}

export async function updateCategory(
  actor: SessionActorContext,
  categoryId: string,
  input: UpdateCategory,
): Promise<CategoryAdmin> {
  const id = validateCategoryId(categoryId);
  const values = validateCategoryInput(input, true);
  const record = await executeRetryableServiceTransaction(getDatabase(), { behavior: "immediate" }, retryPolicy, (context) => {
    requireAdministratorSession(context, actor);
    const current = requireCategory(context, id);
    assertUniqueName(context, values.nameKey, id);
    const result = renameCategory(context, { id, ...values, at: Math.max(Date.now(), current.updatedAt) });
    if (result.kind === "NOT_APPLIED") throw new Error("Category rename preconditions changed inside the transaction.");
    return result.value;
  });
  return toCategoryAdmin(record);
}

export async function archiveCategory(
  actor: SessionActorContext,
  categoryId: string,
): Promise<CategoryAdmin> {
  const id = validateCategoryId(categoryId);
  const record = await executeRetryableServiceTransaction(getDatabase(), { behavior: "immediate" }, retryPolicy, (context) => {
    requireAdministratorSession(context, actor);
    const current = requireCategory(context, id);
    if (getCategoryDependencies(context, id).hasActiveProducts) {
      throw new ApplicationError({ status: 409, code: "CATEGORY_HAS_ACTIVE_PRODUCTS", publicDetail: "Category has active products." });
    }
    const result = archiveRecord(context, id, Math.max(Date.now(), current.updatedAt));
    if (result.kind === "NOT_APPLIED") throw new Error("Category archive preconditions changed inside the transaction.");
    return result.value;
  });
  return toCategoryAdmin(record);
}

export async function deleteCategory(
  actor: SessionActorContext,
  categoryId: string,
): Promise<void> {
  const id = validateCategoryId(categoryId);
  await executeRetryableServiceTransaction(getDatabase(), { behavior: "immediate" }, retryPolicy, (context) => {
    requireAdministratorSession(context, actor);
    requireCategory(context, id);
    if (getCategoryDependencies(context, id).hasProducts) {
      throw new ApplicationError({ status: 409, code: "ENTITY_IN_USE", publicDetail: "Category has associated products." });
    }
    if (deleteRecord(context, id).kind !== "DELETED") {
      throw new Error("Category delete preconditions changed inside the transaction.");
    }
  });
}
