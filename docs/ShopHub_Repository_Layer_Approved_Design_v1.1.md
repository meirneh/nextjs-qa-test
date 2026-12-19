# ShopHub — Repository Layer Approved Design

Version 1.1 | 2026-12-18 | Phase 04, Part 4, Step 2 — CLOSED — PASS | Phase 07, Part 4, Step 2.4 — CLOSED — PASS

## Status and authority

Approved by the user on 2026-11-24, including FC-03B, with the Phase 07 Part 4 Step 2.4 documentation alignment approved on 2026-12-18. This English implementation reference consolidates the CP-04 report of the same date. Architecture Baseline v1.2 and the Roadmap remain authoritative for architecture and progress. The original CP-04 report remains the detailed review evidence. All signatures below are conceptual, not compiled. No implementation or runtime validation was performed during design; the Phase 07 note below records later SUT validation. No identified design blockers. Step 3 requires separate implementation approval.

## 1. Structure and responsibilities

```text
server/database/repository-context.ts
server/database/repository-types.ts
server/modules/catalog/category.repository.ts
server/modules/catalog/product.repository.ts
server/modules/users/user.repository.ts
server/modules/identity/session.repository.ts
server/modules/cart/cart.repository.ts
server/modules/orders/order.repository.ts
```

Six synchronous, server-only repositories cover nine domain entities. Foundation and repositories import `server-only`. Export functions, keep domain types beside their repositories, use direct imports, and allow joins over related schema tables. No inter-repository imports, classes, factories, generic/base repositories or DI framework. No planned changes to orm.ts, index.ts, schema, migrations or dependencies. Repositories do not import connection lifecycle, services, handlers, frontend, cookies or crypto. Technical system state, security generation, seed, readiness, lifecycle and recovery belong to later parts.

## 2. Transaction context contracts

```ts
import type { ShopHubDatabase } from "./orm.ts";
import type { SQLiteTransactionConfig } from "drizzle-orm/sqlite-core";

declare const repositoryContextBrand: unique symbol;

export type ReadContext = {
  readonly [repositoryContextBrand]: "read" | "transaction";
};

export type TransactionContext = ReadContext & {
  readonly [repositoryContextBrand]: "transaction";
};

type DrizzleTransaction = Parameters<
  Parameters<ShopHubDatabase["transaction"]>[0]
>[0];

type ReadExecutor = Pick<ShopHubDatabase, "select">;

type WriteExecutor = Pick<
  DrizzleTransaction,
  "select" | "insert" | "update" | "delete"
>;

type Sync<T> = T extends PromiseLike<unknown> ? never : T;

export declare function createRepositoryReadContext(
  database: ShopHubDatabase,
): ReadContext;

export declare function runRepositoryTransaction<T>(
  database: ShopHubDatabase,
  options: Required<Pick<SQLiteTransactionConfig, "behavior">>,
  work: (context: TransactionContext) => T & Sync<T>,
): T;

export declare function withReadExecutor<T>(
  context: ReadContext,
  execute: (executor: ReadExecutor) => T & Sync<T>,
): T;

export declare function withWriteExecutor<T>(
  context: TransactionContext,
  execute: (executor: WriteExecutor) => T & Sync<T>,
): T;
```

Use one private WeakMap for identity and state and one type-only unique-symbol brand. Privately narrow the existing Drizzle `$client` to inspect `open` and `inTransaction`; never expose it, reopen a connection or call getDatabaseConnection as fallback. Real bound executor facades expose only the listed methods. No ShopHubDatabaseHandle. Ordinary read contexts are reusable while the captured connection is open and outside a transaction; reject their use during a transaction on that connection. Transaction contexts support reads and writes only during their callback.

The service explicitly chooses transaction behavior and owns the atomic unit. Check open/not active before invoking Drizzle once; reject nesting before savepoints. Check identity, validity and active transaction before operations. Invalidate in finally. Materialize results; do not retain contexts, executors or builders. Reject returned promises/thenables; this does not cancel asynchronous work already started. No proxy sandbox or guarantee against deliberate bypass.

Record the first observed failure (including thrown null/undefined, using a distinct failure slot), reject subsequent operations and rethrow it before successful callback completion even if the consumer caught it. NOT_APPLIED is not a technical failure. Preserve original error and cause; if a distinct driver finalization error is observed, preserve both in standard AggregateError with original cause and safe fixed message. Do not claim rollback failure without evidence or recover driver-hidden errors. Driver owns commit/rollback; no repeated rollback, retry or recovery. Reject further use if native transaction remains active after failure; inactive state alone is not proof of recovery.

## 3. Shared and domain types

```ts
export type OffsetWindow = Readonly<{
  offset: number;
  limit: number;
}>;

export type VersionedTarget = Readonly<{
  id: string;
  expectedVersion: number;
}>;

export type ConditionalWrite<T> =
  | Readonly<{ kind: "APPLIED"; value: T }>
  | Readonly<{ kind: "UNCHANGED"; value: T }>
  | Readonly<{ kind: "NOT_APPLIED" }>;

export type ConditionalDelete =
  | Readonly<{ kind: "DELETED" }>
  | Readonly<{ kind: "NOT_APPLIED" }>;
```

```ts
type C = typeof schema.categories.$inferSelect;
type P = typeof schema.products.$inferSelect;
type U = typeof schema.users.$inferSelect;
type S = typeof schema.sessions.$inferSelect;
type Cart = typeof schema.carts.$inferSelect;
type CI = typeof schema.cartItems.$inferSelect;
type O = typeof schema.orders.$inferSelect;
type OI = typeof schema.orderItems.$inferSelect;
type Pay = typeof schema.payments.$inferSelect;
```

```ts
type CategoryRecord = Readonly<C>;

type CategoryReference = Readonly<Pick<C, "id" | "name" | "archivedAt">>;

type ProductRecord = Readonly<
  P & {
    category: CategoryReference;
  }
>;

type CatalogProductRecord = Readonly<
  Omit<P, "stockQuantity"> & {
    category: CategoryReference;
    inStock: boolean;
  }
>;

type InventoryRecord = Readonly<
  Pick<
    P,
    "id" | "name" | "categoryId" | "archivedAt" | "stockQuantity" | "version"
  >
>;

type UserRecord = Readonly<Omit<U, "passwordHash">>;

type UserCredentialRecord = Readonly<
  Pick<
    U,
    | "id"
    | "emailNormalized"
    | "passwordHash"
    | "role"
    | "deactivatedAt"
    | "updatedAt"
  >
>;

type SessionRecord = Readonly<Omit<S, "tokenHash">>;

type SessionWithUser = Readonly<{
  session: SessionRecord;
  user: Pick<U, "id" | "role" | "deactivatedAt">;
}>;

type CartRecord = Readonly<Omit<Cart, "guestTokenHash">>;

type CurrentCartLine = Readonly<{
  item: CI;
  product: Pick<
    P,
    | "id"
    | "name"
    | "imageUrl"
    | "priceMinor"
    | "currency"
    | "stockQuantity"
    | "version"
    | "archivedAt"
  >;
  category: CategoryReference;
}>;

type OrderRecord = Readonly<
  Omit<
    O,
    | "checkoutKey"
    | "checkoutSubjectHash"
    | "checkoutRequestHash"
    | "checkoutCartIdSnapshot"
    | "checkoutCartVersion"
  >
>;

type OrderAccessRecord = Readonly<
  Pick<O, "id" | "userId" | "checkoutSubjectHash" | "guestAccessExpiresAt">
>;

type OrderTransitionRecord = Readonly<
  Pick<
    O,
    | "id"
    | "status"
    | "completedAt"
    | "completedByUserId"
    | "cancelledAt"
    | "cancelledByUserId"
  >
>;

type OrderHistoryRecord = Readonly<
  Pick<
    O,
    | "id"
    | "orderNumber"
    | "userId"
    | "status"
    | "createdAt"
    | "totalMinor"
    | "currency"
  > & {
    itemCount: number;
    paymentResult: Pay["result"] | null;
    paymentVoidedAt: Pay["voidedAt"];
  }
>;

type CheckoutRecord = Readonly<
  Pick<
    O,
    | "id"
    | "orderNumber"
    | "userId"
    | "checkoutSubjectHash"
    | "checkoutRequestHash"
    | "createdAt"
    | "currency"
    | "subtotalMinor"
    | "taxRateBps"
    | "taxMinor"
    | "shippingMinor"
    | "totalMinor"
    | "guestAccessExpiresAt"
  > & {
    originalPayment: Readonly<Omit<Pay, "voidedAt">> | undefined;
  }
>;

type OrderItemRecord = Readonly<OI>;
type PaymentRecord = Readonly<Pay>;

type PaymentVoidRecord = Readonly<Pick<Pay, "orderId" | "result" | "voidedAt">>;
```

```ts
type NewCategory = Readonly<
  Pick<C, "id" | "name" | "nameKey"> & { at: number }
>;

type RenameCategory = NewCategory;

type NewProduct = Readonly<
  Pick<
    P,
    | "id"
    | "categoryId"
    | "name"
    | "description"
    | "imageUrl"
    | "priceMinor"
    | "rating"
    | "reviewsCount"
  > & { at: number }
>;

type ProductCatalogChanges = Readonly<
  Partial<
    Pick<
      P,
      | "categoryId"
      | "name"
      | "description"
      | "imageUrl"
      | "priceMinor"
      | "rating"
      | "reviewsCount"
    >
  >
>;

type UpdateProductCatalog = Readonly<
  VersionedTarget & {
    changes: ProductCatalogChanges;
    at: number;
  }
>;

type SetProductStock = Readonly<
  VersionedTarget & {
    stockQuantity: number;
    at: number;
  }
>;

type AdjustProductStock = Readonly<
  VersionedTarget & {
    delta: number;
    at: number;
  }
>;

type NewUser = Readonly<
  Pick<
    U,
    | "id"
    | "emailNormalized"
    | "firstName"
    | "lastName"
    | "passwordHash"
    | "role"
  > & { at: number }
>;

type UserProfileChanges = Readonly<
  Partial<Pick<U, "emailNormalized" | "firstName" | "lastName">>
>;

type NewSession = Readonly<
  Pick<S, "id" | "userId" | "tokenHash" | "createdAt" | "expiresAt">
>;

type NewCart = Readonly<
  { id: string; at: number } & (
    | { userId: string }
    | { guestTokenHash: string; guestExpiresAt: number }
  )
>;

type CartLineEdit =
  | Readonly<{ kind: "SET"; productId: string; quantity: number }>
  | Readonly<{ kind: "REMOVE"; productId: string }>;

type CartContentChange =
  | Readonly<{ kind: "CLEAR" }>
  | Readonly<{ kind: "EDIT"; edits: readonly CartLineEdit[] }>;

type ApplyCartItems = Readonly<
  VersionedTarget & {
    content: CartContentChange;
    at: number;
  }
>;

type RotateGuestCapability = Readonly<
  VersionedTarget & {
    expectedHash: string;
    replacementHash: string;
    expiresAt: number;
    at: number;
  }
>;

type ConsumeGuestCart = Readonly<
  VersionedTarget & {
    expectedHash: string;
    at: number;
  }
>;

type OrderTransition = Readonly<{
  to: "CANCELLED" | "COMPLETED";
  actorUserId: string;
  at: number;
}>;
```

```ts
type NewOrder = Readonly<
  Pick<
    O,
    | "id"
    | "orderNumber"
    | "checkoutKey"
    | "checkoutSubjectHash"
    | "checkoutRequestHash"
    | "checkoutCartIdSnapshot"
    | "checkoutCartVersion"
    | "customerFirstName"
    | "customerLastName"
    | "customerEmail"
    | "customerPhone"
    | "shippingAddressLine"
    | "shippingCity"
    | "shippingState"
    | "shippingPostalCode"
    | "currency"
    | "subtotalMinor"
    | "taxRateBps"
    | "taxMinor"
    | "shippingMinor"
    | "totalMinor"
    | "createdAt"
  > & {
    status: "CONFIRMED" | "PAYMENT_FAILED";
    currency: "USD";
    taxRateBps: 1000;
    shippingMinor: 0;
  } & (
      | { userId: string; guestAccessExpiresAt: null }
      | { userId: null; guestAccessExpiresAt: number }
    )
>;

type NewOrderItem = Readonly<
  Pick<
    OI,
    | "productId"
    | "productNameSnapshot"
    | "categoryNameSnapshot"
    | "quantity"
    | "unitPriceMinor"
    | "lineTotalMinor"
  >
>;

type NewPayment = Readonly<
  Pick<
    Pay,
    | "orderId"
    | "simulationReference"
    | "amountMinor"
    | "currency"
    | "processedAt"
  > & { currency: "USD" } & (
      | { result: "APPROVED"; rejectionCode: null }
      | { result: "REJECTED"; rejectionCode: string }
    )
>;
```

The positive field lists for NewOrder, NewOrderItem and NewPayment are approved. Use explicit SQL column selection and write mapping, not whole-input spreads. Password hash only in credential lookup; session and guest hashes are lookup parameters, not ordinary records. Historical hashes only in access/replay projections. CheckoutRecord reconstructs original outcome, excluding current status and later void. Missing required payment is inconsistency. Readonly is not persistent immutability.

Initial values: Category unarchived; Product USD, stock/version zero, unarchived; User active; Session unrevoked; Cart version zero and exclusive ownership; Order cancellation/completion metadata null; Payment voidedAt null. Secure Bootstrap persists an empty Guest Cart before issuing its Guest Cart Credential. Every authorized Guest Cart Credential must match a valid persisted Guest Cart; a missing match never authorizes operations or creates a cart. Guest first-add uses the previously persisted cart. Removing the last Guest item and Clear Cart preserve the empty Guest Cart and credential. Account first-add may still create its Account Cart. Use supplied timestamps as specified; creation timestamps never change. Guard safe integers, physical ranges, representable timestamps, schema-compatible IDs/hashes, valid discriminants, exclusive ownership, nonempty allowed patches, SET quantities 1–100 and duplicate product IDs in plans. Service converts zero quantity to REMOVE, normalizes data, authorizes, selects registration role CUSTOMER, calculates money, stock and merge rules. No historical updates to ownership, binding, snapshots, original payment result or amounts.

## 4. Inventory composition

Service calls listInventory, extracts page IDs and calls getReturnableQuantities once. Order Repository sums OrderItem.quantity grouped by productId for CONFIRMED orders, including archived products. Deduplicate IDs; missing quantities are zero, empty input returns empty map without query. This does not establish product existence. Two queries for a nonempty page, plus countInventory when needed. No N+1 or repository dependency. DTO mapping: productId=id, productName=name, categoryId, archived=archivedAt != null, stockQuantity, inStock=stockQuantity > 0, returnableQuantity from map, maximumAllowedStock=10000-returnableQuantity, version. Service checks capacity and invariants without silently repairing data. Repeat relevant reads inside the same transaction as stock writes; ordinary independent reads do not guarantee a shared snapshot.

## 5. Complete domain method signatures

All functions are synchronous and exported. Missing lookup returns undefined; empty list returns []; absent dependencies return false without establishing parent existence. Insert succeeds or throws; collisions are not automatically idempotent. All mutations require TransactionContext. List/count share predicates.

### Category

```ts
type CategoryKey = Readonly<{ id: string }> | Readonly<{ nameKey: string }>;

type CategoryDependencies = Readonly<{
  hasProducts: boolean;
  hasActiveProducts: boolean;
}>;

export declare function findCategory(
  ctx: ReadContext,
  key: CategoryKey,
): CategoryRecord | undefined;

export declare function listCategories(
  ctx: ReadContext,
  query: CategoryQuery,
): readonly CategoryRecord[];

export declare function countCategories(
  ctx: ReadContext,
  filters: CategoryFilters,
): number;

export declare function insertCategory(
  ctx: TransactionContext,
  input: NewCategory,
): CategoryRecord;

export declare function renameCategory(
  ctx: TransactionContext,
  input: RenameCategory,
): ConditionalWrite<CategoryRecord>;

export declare function archiveCategory(
  ctx: TransactionContext,
  id: string,
  at: number,
): ConditionalWrite<CategoryRecord>;

export declare function getCategoryDependencies(
  ctx: ReadContext,
  id: string,
): CategoryDependencies;

export declare function deleteCategory(
  ctx: TransactionContext,
  id: string,
): ConditionalDelete;
```

### Product and Inventory

```ts
type ProductReferences = Readonly<{
  hasCartItems: boolean;
  hasOrderItems: boolean;
}>;

export declare function findProductById(
  ctx: ReadContext,
  id: string,
): ProductRecord | undefined;

export declare function findProductsByIds(
  ctx: ReadContext,
  ids: readonly string[],
): ReadonlyMap<string, ProductRecord>;

export declare function listProducts(
  ctx: ReadContext,
  query: ProductQuery,
): readonly CatalogProductRecord[];

export declare function countProducts(
  ctx: ReadContext,
  filters: ProductFilters,
): number;

export declare function listInventory(
  ctx: ReadContext,
  query: InventoryQuery,
): readonly InventoryRecord[];

export declare function countInventory(
  ctx: ReadContext,
  filters: InventoryFilters,
): number;

export declare function insertProduct(
  ctx: TransactionContext,
  input: NewProduct,
): Readonly<P>;

export declare function updateProductCatalog(
  ctx: TransactionContext,
  input: UpdateProductCatalog,
): ConditionalWrite<Readonly<P>>;

export declare function archiveProduct(
  ctx: TransactionContext,
  target: VersionedTarget,
  at: number,
): ConditionalWrite<Readonly<P>>;

export declare function getProductReferences(
  ctx: ReadContext,
  id: string,
): ProductReferences;

export declare function deleteProduct(
  ctx: TransactionContext,
  target: VersionedTarget,
): ConditionalDelete;

export declare function setProductStock(
  ctx: TransactionContext,
  input: SetProductStock,
): ConditionalWrite<Readonly<P>>;

export declare function adjustProductStock(
  ctx: TransactionContext,
  input: AdjustProductStock,
): ConditionalWrite<Readonly<P>>;
```

### User

```ts
type UserKey = Readonly<{ id: string }> | Readonly<{ emailNormalized: string }>;

export declare function findUser(
  ctx: ReadContext,
  key: UserKey,
): UserRecord | undefined;

export declare function findUserCredentialByEmail(
  ctx: ReadContext,
  emailNormalized: string,
): UserCredentialRecord | undefined;

export declare function listUsers(
  ctx: ReadContext,
  query: UserQuery,
): readonly UserRecord[];

export declare function countUsers(
  ctx: ReadContext,
  filters: UserFilters,
): number;

export declare function insertUser(
  ctx: TransactionContext,
  input: NewUser,
): UserRecord;

export declare function updateUserProfile(
  ctx: TransactionContext,
  id: string,
  changes: UserProfileChanges,
  at: number,
): ConditionalWrite<UserRecord>;

export declare function setUserRole(
  ctx: TransactionContext,
  id: string,
  role: U["role"],
  at: number,
): ConditionalWrite<UserRecord>;

export declare function deactivateUser(
  ctx: TransactionContext,
  id: string,
  at: number,
): ConditionalWrite<UserRecord>;

export declare function countActiveAdministrators(
  ctx: ReadContext,
  excludingUserId?: string,
): number;
```

### Session

```ts
type SessionKey = Readonly<{ id: string }> | Readonly<{ tokenHash: string }>;

export declare function findSession(
  ctx: ReadContext,
  key: SessionKey,
): SessionWithUser | undefined;

export declare function insertSession(
  ctx: TransactionContext,
  input: NewSession,
): SessionRecord;

export declare function revokeSession(
  ctx: TransactionContext,
  id: string,
  at: number,
): ConditionalWrite<SessionRecord>;

export declare function revokeUserSessions(
  ctx: TransactionContext,
  userId: string,
  at: number,
): number;
```

### Cart

```ts
type CartKey =
  | Readonly<{ id: string }>
  | Readonly<{ userId: string }>
  | Readonly<{ guestTokenHash: string }>;

export declare function findCart(
  ctx: ReadContext,
  key: CartKey,
): CartRecord | undefined;

export declare function insertCart(
  ctx: TransactionContext,
  input: NewCart,
): CartRecord;

export declare function listCartItems(
  ctx: ReadContext,
  cartId: string,
): readonly CurrentCartLine[];

export declare function applyCartItems(
  ctx: TransactionContext,
  input: ApplyCartItems,
): ConditionalWrite<CartRecord>;

export declare function rotateGuestCapability(
  ctx: TransactionContext,
  input: RotateGuestCapability,
): Exclude<ConditionalWrite<CartRecord>, { kind: "UNCHANGED" }>;

export declare function deleteConsumedGuestCart(
  ctx: TransactionContext,
  input: ConsumeGuestCart,
): ConditionalDelete;
```

### Orders and Payments

```ts
export declare function findOrderById(
  ctx: ReadContext,
  id: string,
): OrderRecord | undefined;

export declare function findOrderAccessById(
  ctx: ReadContext,
  id: string,
): OrderAccessRecord | undefined;

export declare function findCheckoutByKey(
  ctx: ReadContext,
  checkoutKey: string,
): CheckoutRecord | undefined;

export declare function listOrders(
  ctx: ReadContext,
  query: OrderQuery,
): readonly OrderHistoryRecord[];

export declare function countOrders(
  ctx: ReadContext,
  filters: OrderFilters,
): number;

export declare function insertOrder(
  ctx: TransactionContext,
  input: NewOrder,
): OrderRecord;

export declare function insertOrderItems(
  ctx: TransactionContext,
  orderId: string,
  items: readonly NewOrderItem[],
): void;

export declare function listOrderItems(
  ctx: ReadContext,
  orderId: string,
): readonly OrderItemRecord[];

export declare function insertPayment(
  ctx: TransactionContext,
  input: NewPayment,
): PaymentRecord;

export declare function findPayment(
  ctx: ReadContext,
  orderId: string,
): PaymentRecord | undefined;

export declare function transitionOrder(
  ctx: TransactionContext,
  id: string,
  transition: OrderTransition,
): ConditionalWrite<OrderTransitionRecord>;

export declare function voidApprovedPayment(
  ctx: TransactionContext,
  orderId: string,
  at: number,
): ConditionalWrite<PaymentVoidRecord>;

export declare function getReturnableQuantities(
  ctx: ReadContext,
  productIds: readonly string[],
): ReadonlyMap<string, number>;
```

Product multi-lookup deduplicates IDs, omits missing rows, promises no order, returns empty map for empty input. Service groups stock deltas per product. Category rename is last accepted wins; archive requires no active products and delete requires no products. Product deletion requires expected version and no cart/order references. User role/deactivation and last ADMIN protection are service-coordinated; credential lookup includes inactive users. Session lookup includes current user role/state; revocation preserves expiry and returns count for bulk revocation. Cart has no independent line writes or public touch/bump; service handles persisted empty Guest Cart bootstrap integration, authorization, merge and cart content. Order items are insert-only; itemCount sums quantities, history uses snapshots and count does not multiply orders through joins. No generic CRUD, ordinary user/order/payment deletion, reactivation, unarchive or historical edits.

## 6. Query contracts

```ts
type Visibility = "ACTIVE" | "ARCHIVED" | "ALL";
type Availability = "IN_STOCK" | "OUT_OF_STOCK";
type UserRole = U["role"];
type UserStatus = "ACTIVE" | "INACTIVE";
type OrderStatus = O["status"];

type CategorySort = "name" | "-name";
type ProductSort = "name" | "-name" | "priceMinor" | "-priceMinor" | "-rating";
type InventorySort = "name" | "stockQuantity" | "-stockQuantity";
type UserSort = "createdAt" | "-createdAt" | "email" | "-email";
type OrderSort = "createdAt" | "-createdAt";

type CategoryFilters = Readonly<{ visibility: Visibility }>;
type CategoryQuery = CategoryFilters &
  Readonly<{
    sort: CategorySort;
    window: OffsetWindow;
  }>;

type ProductFilters = Readonly<{
  search?: string;
  categoryId?: string;
  minPriceMinor?: number;
  maxPriceMinor?: number;
  availability?: Availability;
  visibility: Visibility;
}>;
type ProductQuery = ProductFilters &
  Readonly<{
    sort: ProductSort;
    window: OffsetWindow;
  }>;

type InventoryFilters = Readonly<{
  search?: string;
  categoryId?: string;
  availability?: Availability;
  visibility: Visibility;
}>;
type InventoryQuery = InventoryFilters &
  Readonly<{
    sort: InventorySort;
    window: OffsetWindow;
  }>;

type UserFilters = Readonly<{
  search?: string;
  role?: UserRole;
  status?: UserStatus;
}>;
type UserQuery = UserFilters &
  Readonly<{
    sort: UserSort;
    window: OffsetWindow;
  }>;

type OrderSelection =
  | Readonly<{ kind: "USER"; userId: string }>
  | Readonly<{ kind: "ALL" }>;

type OrderFilters = Readonly<{
  selection: OrderSelection;
  status?: OrderStatus;
  createdFrom?: number;
  createdTo?: number;
}>;
type OrderQuery = OrderFilters &
  Readonly<{
    sort: OrderSort;
    window: OffsetWindow;
  }>;
```

Service resolves defaults and authorization. Order scope mine maps to USER with session user ID; all with userId maps to USER with requested ID; all without userId maps to ALL including guests. Only ADMIN may request all or archived/all visibility. userId with mine is invalid. Category/Product default ACTIVE; Inventory ALL; User has no default active filter. Default sorts: Category/Product/Inventory name; User/Order -createdAt. Page defaults 1, pageSize 20, maximum 100. REST totalItems is canonical; totalResults documentary correction pending. No persistence Page<T>.

QD-01–QD-08: literal whole-term contains using parameterized `instr(lower(field), lower(parameter)) > 0`; trim, 1–200 Unicode code points, preserve internal spaces, no Unicode normalization. ASCII-only case equivalence; accents and non-ASCII case significant. Product searches name OR description; Inventory name; User OR firstName, lastName, firstName + single space + lastName, emailNormalized. Other filters AND. No LIKE wildcard semantics for %, \_ or backslash. Explicit NOCASE name/email sort, numeric sort for numeric fields, BINARY ASC string ID tie-break. Price filters inclusive 0–MAX_SAFE_INTEGER, min=max valid, min>max invalid; write price starts at 1. Availability stock >0 or =0; archived/deactivated predicates use null status. Valid nonexistent category/user ID returns empty. Date from inclusive, to exclusive; from>=to invalid. Omitted properties absent/undefined, not empty/null. Safe integer page and BigInt offset calculation; reject unsafe offset, out-of-range valid page empty. Counts and aggregates safe integers, empty SUM zero; totalPages computed safely using BigInt. No immutable snapshot across requests. HTTP parses duplicates/unknown fields and maps invalid query to 422; service resolves defaults and authorization; repository uses technical guards and fixed sort mapping.

## 7. Conditional writes

APPLIED and DELETED are effective changes subject to rollback, not commit proof. UNCHANGED requires all applicable preconditions; NOT_APPLIED means absence or failed predicate. Exceptions are technical failures. Do not rely only on affected row count. Version checks precede no-op; stale version is NOT_APPLIED even if desired state already exists. Effective version overflow throws a technical exception; no wrap/reset. No-op preserves all timestamps and versions. Exact persisted equality, not NOCASE. Empty patches invalid.

| Operation               | Conditional behavior                                                                                                               |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Category rename         | Equal name/key unchanged; effective update sets updatedAt                                                                          |
| Category archive        | No active products; already archived and valid unchanged; effective sets archivedAt/updatedAt                                      |
| Product catalog/archive | Expected version first; effective change increments once and updates timestamp; repeated archive with correct version unchanged    |
| Stock set/adjust        | Expected version first; same stock/zero delta unchanged; effective increments once; service checks stock plus returnables capacity |
| User profile/role       | Exact equality unchanged; effective updates timestamp; no version                                                                  |
| User deactivate         | Already deactivated unchanged; effective sets deactivatedAt/updatedAt                                                              |
| Session revoke          | Already revoked unchanged; effective sets revokedAt only                                                                           |
| Cart content            | Version first; no-op unchanged; one version increment per effective plan; modified line timestamps only                            |
| Order cancel            | CONFIRMED to CANCELLED; repeated CANCELLED unchanged; actor/date set once                                                          |
| Order complete          | CONFIRMED to COMPLETED; repeated COMPLETED not applied                                                                             |
| Payment void            | APPROVED unvoided applies; already voided unchanged; REJECTED not applied; processedAt preserved                                   |

Cart REMOVE absent or CLEAR empty may be unchanged at primitive level; service preserves endpoint-specific rejection. Missing cart row not applied. Secure Bootstrap persistence is service-owned and occurs before a Guest Cart Credential is returned; repository operations do not create implicit Guest Carts. Guest Cart Credential authorization requires the matching persisted Guest Cart, and Guest first-add applies to that existing row. Removing the last Guest item and CLEAR preserve the persisted empty Guest Cart. Guest rotation requires existing guest cart, matching hash/version, stored expiry > at, distinct replacement hash, new expiry > at and <= stored expiry. Updates hash, expiry and updatedAt only, not content version/items/ownership. Same hash not applied; never unchanged; unique collision throws. Old hash invalid after commit. Service revalidates authorization and generates credentials; version alone is not authorization. Guest consumption requires matching hash/version and valid expiry, deletes source with line cascade; service aborts entire merge if consumption fails.

## 8. Error and architecture boundaries

AD-004/006/012/014/018/019/020/024/025/026/027/029/038/044/060 remain applicable. Service owns transactions, authorization, business calculations, contextual error classification and bounded whole-transaction contention retry. Repository preserves original SQLite error/cause/code, uses parameterized SQL and atomic predicates, no HTTP errors, no SQL message parsing, no raw SQL/parameter/hash logging. Classification requires operation and independent evidence; unexpected constraint is not automatically 409. Checkout collision requires rollback and fresh replay lookup. No implicit initialization, retry, security generation, lifecycle or recovery. SQLITE_LOCKED behavior remains to be validated. Service aborts atomic units on unacceptable conditional results.

## 9. Implementation and validation sequence

| Block  | Scope and required validation                                                                                                                                |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Step 3 | Two Foundation files; compile types, facades, identity/expiry, read-in-transaction, nesting, thenables, first failure, rollback/finalization; no ORM changes |
| 4.1    | Category lookups, unique, filters/sort/count, rename/no-op, dependencies/delete                                                                              |
| 4.2    | Product/Inventory literal search, filters/sort, CAS, archive, stock, overflow, references                                                                    |
| 4.3    | User/Session projections, search, role/status, ADMIN count, revocation; no login/RBAC                                                                        |
| 4.4    | Cart ownership, unique, multiline plans, version/no-op, rotation/hash/expiry, consumption                                                                    |
| 4.5    | Order/Items/Payment restricted inputs, insert-only, replay, transitions/void, count, grouped returnables                                                     |
| Step 5 | Cross-repository atomicity, rollback, contention, partial failures, shared contexts and inventory composition                                                |
| Step 6 | Review coverage, scope, evidence, diffs, integrity and explicit Part 4 approval                                                                              |

Each block requires reviewed diffs, local validation evidence and user approval. Foundation and schema are the dependencies; repositories do not depend on one another. Validate grouped returnables in 4.5 and inventory composition in Step 5. Integrated cases include checkout rollback across order/items/payment/stock/cart, merge rollback on failed source consumption, deactivation plus session revocation, competing cancel/complete and guest acquisitions, service abort on NOT_APPLIED, equivalent filters and stable order. No complete services/endpoints/lifecycle for repository validation. User runs local validations; Codex does not run tests without explicit authorization.

### Phase 07 Part 4 Step 2.4 review note

The Persisted Empty Guest Cart decision was implemented and functionally validated in Phase 07 Part 4 Step 2.4. The repository contract remains unchanged: existing cart operations and signatures are sufficient; the Service layer persists the empty Guest Cart before credential issuance and requires a valid persisted match for authorization. The cumulative Step 2.4 result was 45/45 PASS, 0 FAIL, 0 BLOCKED. This result covers the executed scenarios only and is not evidence for unexecuted scenarios. Accepted coverage limitations were: no real-time expiry tests; cookie lifecycle validated with curl rather than a browser; Clear Cart validated with a single distinct product in the cart (multi-product cart clearing was not explicitly tested); and stale-version conflicts validated by sequential requests rather than true simultaneous concurrency.

## 10. Readiness and integrity

All four design checkpoints approved. FC-03B positive field lists approved. Static schema compatibility only; compilation, actual SQLite concurrency, context guards, finalization, aggregate safety and search performance remain deferred. Contains/NOCASE may scan or sort; no evidence warrants new indexes now. Documentation correction totalResults to totalItems pending. No identified technical design blockers.

At design closure Codex reported master, HEAD c1fd2abafa7f2500f5897f0952a354ae8029804d, equal to local origin/master, divergence 0/0, clean working tree/staging. Zero file changes, dependency changes, tests, database operations or Git mutations during CP-04. Local read-only inspection via PowerShell, ripgrep and Git; no MCP/network. Some output truncation resolved by focused reads. This is historical reported evidence, not a new repository audit; subsequent roadmap documentation changes are separate.

Source: CP-04 Final Contract Adjustments & Approval report, 2026-11-24, 1,200 lines; user approval in session ShopHub QA Playground 04.13 Database Repository Layer. This English consolidation preserves the conceptual TypeScript declarations and summarizes the accompanying design rules; consult the original report for detailed review evidence.
