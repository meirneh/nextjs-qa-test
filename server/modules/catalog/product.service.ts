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
import { findCategory } from "./category.repository.ts";
import { toProductAdmin, toProductPublic } from "./product.dto.ts";
import type { CreateProduct, ExpectedVersion, ProductAdmin, ProductPublic, UpdateProduct } from "./product.dto.ts";
import {
  archiveProduct as archiveRecord, countProducts, deleteProduct as deleteRecord,
  findProductById, getProductReferences, insertProduct, listProducts as listRecords,
  updateProductCatalog,
} from "./product.repository.ts";
import type { CatalogProductRecord, ProductRecord } from "./product.repository.ts";
import { validateCreateProduct, validateExpectedVersion, validateProductId, validateUpdateProduct } from "./product.validation.ts";
import type { ProductListQuery } from "./product.validation.ts";

// Callbacks contain only transactional work; each retry starts fresh after rollback.
const retryPolicy: SafeTransactionRetryPolicy = {
  safeToRepeat: true, delaysMilliseconds: [25, 75], retryAfterSeconds: 1,
};

function requireProduct(context: ReadContext, id: string): ProductRecord {
  const record = findProductById(context, id);
  if (record === undefined) {
    throw new ApplicationError({ status: 404, code: "NOT_FOUND", publicDetail: "Product not found." });
  }
  return record;
}

function requireActiveCategory(context: ReadContext, id: string): void {
  const category = findCategory(context, { id });
  if (category === undefined) {
    throw new ApplicationError({ status: 404, code: "NOT_FOUND", publicDetail: "Category not found." });
  }
  if (category.archivedAt !== null) {
    throw new ApplicationError({ status: 409, code: "CATEGORY_ARCHIVED", publicDetail: "Category is archived." });
  }
}

function requireVersion(record: ProductRecord, expectedVersion: number): void {
  if (record.version !== expectedVersion) {
    throw new ApplicationError({ status: 409, code: "REVISION_CONFLICT", publicDetail: "Product version does not match the expected version." });
  }
}

function readProductPage(query: ProductListQuery): Page<CatalogProductRecord> {
  const window = paginationWindow(query);
  const context = createRepositoryReadContext(getDatabase());
  const items = listRecords(context, { ...query, window });
  return pageResponse(items, query, countProducts(context, query));
}

export function listProducts(query: ProductListQuery): Page<ProductPublic> {
  enforceAuthorizationBoundary(query.visibility === "ACTIVE" ? operationSecurity.public : operationSecurity.administrative);
  const page = readProductPage(query);
  return { ...page, items: page.items.map(toProductPublic) };
}

export function getProduct(productId: string): ProductPublic {
  enforceAuthorizationBoundary(operationSecurity.public);
  const id = validateProductId(productId);
  const record = requireProduct(createRepositoryReadContext(getDatabase()), id);
  if (record.archivedAt !== null) {
    throw new ApplicationError({ status: 404, code: "NOT_FOUND", publicDetail: "Product not found." });
  }
  return toProductPublic(record);
}

// Internal business functions are server-only; HTTP callers must enforce the security boundary.
export function listProductsAdmin(query: ProductListQuery): Page<ProductAdmin> {
  const page = readProductPage(query);
  return { ...page, items: page.items.map(toProductAdmin) };
}

export function getProductAdmin(productId: string): ProductAdmin {
  const id = validateProductId(productId);
  return toProductAdmin(requireProduct(createRepositoryReadContext(getDatabase()), id));
}

export async function createProduct(
  actor: SessionActorContext,
  input: CreateProduct,
): Promise<ProductAdmin> {
  const values = validateCreateProduct(input);
  const id = randomUUID();
  const record = await executeRetryableServiceTransaction(getDatabase(), { behavior: "immediate" }, retryPolicy, (context) => {
    requireAdministratorSession(context, actor);
    requireActiveCategory(context, values.categoryId);
    insertProduct(context, { id, ...values, at: Date.now() });
    return requireProduct(context, id);
  });
  return toProductAdmin(record);
}

export async function updateProduct(
  actor: SessionActorContext,
  productId: string,
  input: UpdateProduct,
): Promise<ProductAdmin> {
  const id = validateProductId(productId);
  const { expectedVersion, ...changes } = validateUpdateProduct(input);
  const record = await executeRetryableServiceTransaction(getDatabase(), { behavior: "immediate" }, retryPolicy, (context) => {
    requireAdministratorSession(context, actor);
    const current = requireProduct(context, id);
    requireVersion(current, expectedVersion);
    const categoryId = changes.categoryId ?? current.categoryId;
    if (current.archivedAt === null) {
      requireActiveCategory(context, categoryId);
    } else if (changes.categoryId !== undefined && findCategory(context, { id: categoryId }) === undefined) {
      throw new ApplicationError({ status: 404, code: "NOT_FOUND", publicDetail: "Category not found." });
    }
    const result = updateProductCatalog(context, { id, expectedVersion, changes, at: Math.max(Date.now(), current.updatedAt) });
    if (result.kind === "NOT_APPLIED") throw new Error("Product update preconditions changed inside the transaction.");
    return result.kind === "UNCHANGED" ? current : requireProduct(context, id);
  });
  return toProductAdmin(record);
}

export async function archiveProduct(
  actor: SessionActorContext,
  productId: string,
  input: ExpectedVersion,
): Promise<ProductAdmin> {
  const id = validateProductId(productId);
  const { expectedVersion } = validateExpectedVersion(input);
  const record = await executeRetryableServiceTransaction(getDatabase(), { behavior: "immediate" }, retryPolicy, (context) => {
    requireAdministratorSession(context, actor);
    const current = requireProduct(context, id);
    requireVersion(current, expectedVersion);
    const result = archiveRecord(context, { id, expectedVersion }, Math.max(Date.now(), current.updatedAt));
    if (result.kind === "NOT_APPLIED") throw new Error("Product archive preconditions changed inside the transaction.");
    return result.kind === "UNCHANGED" ? current : requireProduct(context, id);
  });
  return toProductAdmin(record);
}

export async function deleteProduct(
  actor: SessionActorContext,
  productId: string,
  input: ExpectedVersion,
): Promise<void> {
  const id = validateProductId(productId);
  const { expectedVersion } = validateExpectedVersion(input);
  await executeRetryableServiceTransaction(getDatabase(), { behavior: "immediate" }, retryPolicy, (context) => {
    requireAdministratorSession(context, actor);
    requireVersion(requireProduct(context, id), expectedVersion);
    const references = getProductReferences(context, id);
    if (references.hasCartItems || references.hasOrderItems) {
      throw new ApplicationError({ status: 409, code: "ENTITY_IN_USE", publicDetail: "Product has associated cart or order items." });
    }
    if (deleteRecord(context, { id, expectedVersion }).kind !== "DELETED") {
      throw new Error("Product delete preconditions changed inside the transaction.");
    }
  });
}
