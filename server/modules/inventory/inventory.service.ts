import "server-only";

import { getDatabase } from "../../database/index.ts";
import { createRepositoryReadContext } from "../../database/repository-context.ts";
import type { ReadContext } from "../../database/repository-context.ts";
import { ApplicationError } from "../../http/application-error.ts";
import { pageResponse, paginationWindow } from "../../http/pagination.ts";
import type { Page } from "../../http/pagination.ts";
import { executeRetryableServiceTransaction } from "../../services/service-transaction.ts";
import type { SafeTransactionRetryPolicy } from "../../services/service-transaction.ts";
import { requireAdministratorSession } from "../identity/session.service.ts";
import type { SessionActorContext } from "../identity/session.service.ts";
import {
  countInventory,
  findProductById,
  listInventory as listRecords,
  setProductStock,
} from "../catalog/product.repository.ts";
import type { InventoryRecord, ProductRecord } from "../catalog/product.repository.ts";
import { getReturnableQuantities } from "../orders/order.repository.ts";
import { toInventoryItem } from "./inventory.dto.ts";
import type { InventoryItem, SetInventory } from "./inventory.dto.ts";
import { validateInventoryProductId, validateSetInventory } from "./inventory.validation.ts";
import type { InventoryListQuery } from "./inventory.validation.ts";

// Callbacks contain only transactional work; each retry starts fresh after rollback.
const retryPolicy: SafeTransactionRetryPolicy = {
  safeToRepeat: true,
  delaysMilliseconds: [25, 75],
  retryAfterSeconds: 1,
};

function requireProduct(context: ReadContext, id: string): ProductRecord {
  const record = findProductById(context, id);
  if (record === undefined) {
    throw new ApplicationError({
      status: 404,
      code: "NOT_FOUND",
      publicDetail: "Product not found.",
    });
  }
  return record;
}

function requireVersion(record: ProductRecord, expectedVersion: number): void {
  if (record.version !== expectedVersion) {
    throw new ApplicationError({
      status: 409,
      code: "REVISION_CONFLICT",
      publicDetail: "Product version does not match the expected version.",
    });
  }
}

function returnableQuantity(context: ReadContext, productId: string): number {
  return getReturnableQuantities(context, [productId]).get(productId) ?? 0;
}

function inventoryPage(query: InventoryListQuery): Page<InventoryRecord> {
  const window = paginationWindow(query);
  const context = createRepositoryReadContext(getDatabase());
  const items = listRecords(context, { ...query, window });
  return pageResponse(items, query, countInventory(context, query));
}

// Internal business functions are server-only; HTTP callers must enforce the security boundary.
export function listInventory(query: InventoryListQuery): Page<InventoryItem> {
  const page = inventoryPage(query);
  const context = createRepositoryReadContext(getDatabase());
  const quantities = getReturnableQuantities(context, page.items.map((item) => item.id));
  return {
    ...page,
    items: page.items.map((item) => toInventoryItem(item, quantities.get(item.id) ?? 0)),
  };
}

export function getInventory(productId: string): InventoryItem {
  const id = validateInventoryProductId(productId);
  const context = createRepositoryReadContext(getDatabase());
  const record = requireProduct(context, id);
  return toInventoryItem(record, returnableQuantity(context, id));
}

export async function setInventory(
  actor: SessionActorContext,
  productId: string,
  input: SetInventory,
): Promise<InventoryItem> {
  const id = validateInventoryProductId(productId);
  const values = validateSetInventory(input);
  return executeRetryableServiceTransaction(
    getDatabase(),
    { behavior: "immediate" },
    retryPolicy,
    (context) => {
      requireAdministratorSession(context, actor);
      const current = requireProduct(context, id);
      requireVersion(current, values.expectedVersion);
      const returnable = returnableQuantity(context, id);
      const maximumAllowedStock = 10_000 - returnable;
      if (values.stockQuantity > maximumAllowedStock) {
        throw new ApplicationError({
          status: 409,
          code: "INVENTORY_CAPACITY_EXCEEDED",
          publicDetail: "Requested stock exceeds the available inventory capacity.",
        });
      }
      const result = setProductStock(context, {
        id,
        expectedVersion: values.expectedVersion,
        stockQuantity: values.stockQuantity,
        at: Math.max(Date.now(), current.updatedAt),
      });
      if (result.kind === "NOT_APPLIED") {
        throw new Error("Product stock preconditions changed inside the transaction.");
      }
      return toInventoryItem(result.value, returnable);
    },
  );
}
