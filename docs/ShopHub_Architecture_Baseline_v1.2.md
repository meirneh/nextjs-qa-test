# ShopHub — Full-Stack QA Playground

## Approved Architecture Baseline

Version 1.2 | 2026-12-18 | Phase 03 CLOSED — PASS | Phase 04 Part 1 CLOSED — PASS | Phase 07 Part 4 Step 2.4 CLOSED — PASS

Repository: https://github.com/meirneh/nextjs-qa-test

This is the implementation reference accompanying the ShopHub Roadmap. It consolidates the approved Phase 03 design, Phase 04 Part 1 platform validation, and the approved Phase 07 Part 4 Step 2.4 documentation alignment. Later approved corrections supersede earlier proposals. Physical implementation details and technical validations remain open where identified. No new feature or architectural decision is authorized by this consolidation. The SRS and adapted STD belong to Phase 10.

Baseline: AD-001–AD-073; nine persistent domain entities; 44 REST operations; ten administrative pages; zero identified architectural blockers or required corrections. All seven design Parts are closed.

## 1. Requirements, constraints and principles

Mission: extend the existing ecommerce into a stable, reproducible, locally controlled full-stack SUT for manual, UI, API, database, integration, E2E, security, accessibility, performance and CI/CD testing. Independent automation frameworks are not part of this repository.

Preserve home, catalog, search, filters, sorting, product details, cart, checkout and confirmation, original product IDs/data and useful test IDs. Replace simulated order persistence with real persistent orders; payment remains simulated. Support guest and authenticated shopping, registration/login/logout, customer order history and eligible cancellation, basic administration of products/categories/inventory/users/orders, controlled lifecycle, API documentation and diagnostics. No public hosting requirement.

| ID     | Requirement               |
| ------ | ------------------------- |
| AR-001 | Functional Preservation   |
| AR-002 | Separation of Concerns    |
| AR-003 | Data Persistence          |
| AR-004 | API Testability           |
| AR-005 | Data Integrity            |
| AR-006 | Security                  |
| AR-007 | Controlled Data Lifecycle |
| AR-008 | Environment Isolation     |
| AR-009 | Portability               |
| AR-010 | Observability             |
| AR-011 | Maintainability           |
| AR-012 | Automation Independence   |
| AR-013 | Reproducibility           |
| AR-014 | Local Development         |

Constraints AC-001–010 respectively: preserve ecommerce; extend rather than rebuild; avoid unnecessary complexity; no real payment; no mandatory public hosting; no mandatory local Docker; no new automation frameworks in SUT repository; no speculative refactoring; no unnecessary external services; Windows/Linux compatibility.

Principles AP-001–006 respectively: Simplicity First; Testability by Design; Separation of Concerns; Data Integrity & Reproducibility; Security by Design; Incremental Development.

Historical QA_TEST_INSTRUCTIONS.md applies to the original assignment only; preserve it unchanged. Phase 02 was static: 13 test definitions versus 41 documented cases, not a verified coverage or pass rate. Legacy test traceability and completion are deferred; test_cases_guide.txt remains outside the repository. Phase 02 had no verified runtime baseline; subsequent limited runtime evidence is recorded in section 13.

## 2. Stack and architecture

Approved local platform versions after Phase 04 Part 1:

| Technology            | Version | Classification                     |
| --------------------- | ------- | ---------------------------------- |
| Node.js               | 24.17.0 | Node 24 LTS, Windows x64 validated |
| npm                   | 11.13.0 | Local tooling                      |
| Next.js               | 16.4.6  | Runtime                            |
| eslint-config-next    | 16.4.6  | Development                        |
| React / React DOM     | 19.2.0  | Runtime                            |
| TypeScript            | 5.9.3   | Development, existing resolution   |
| Playwright            | 1.57.0  | Existing legacy test tooling       |
| SQLite                | 3.54.1  | Observed native runtime            |
| drizzle-orm           | 0.45.4  | Runtime                            |
| better-sqlite3        | 13.1.1  | Runtime                            |
| argon2 (node-argon2)  | 0.45.2  | Runtime                            |
| drizzle-kit           | 0.31.11 | Development                        |
| @types/better-sqlite3 | 9.6.0   | Development                        |
| @types/node           | 24.19.2 | Development                        |

The six persistence dependencies and the two Next.js upgrades are pinned exactly. Existing unrelated dependency declarations remain unchanged. jose remains approved for signed capabilities but is not installed; its exact version requires validation when needed. Do not upgrade unrelated dependencies speculatively. See section 13 for validation scope and accepted security risks.

```text
Presentation (storefront, account, admin)
  -> versioned REST Route Handlers
  -> application/business services
  -> transaction-aware repositories
  -> Drizzle + better-sqlite3
  -> SQLite
```

Modular monolith, single Next.js application and database. Node runtime, not Edge. Server-only boundaries; frontend uses REST, never SQLite. Conceptual directories: app/api/v1/{auth,products,categories,inventory,users,orders}, app/api/{health,openapi}, app/account, app/admin, components, context, lib/api-client, contracts, server/modules/{catalog,inventory,identity,users,orders,payments}, server/{db,auth,http,observability}, database/{migrations,seeds,fixtures}, scripts, docs/openapi. Exact paths are implementation details. No microservices, external DB server or speculative DI framework.

Lazy connection per process/path, reuse across development HMR, no initialization on import. Enable foreign keys on every connection; validate WAL, busy timeout and native addon loading. Close connections before destructive lifecycle. Native modules installed for target OS/architecture, not copied from Windows to Linux. SQLite single writer; short synchronous transactions, no async callback or external I/O inside write transaction. Independent QA can use native SQLite drivers without Drizzle.

## 3. Logical database model

Nine domain tables. English plural snake_case; opaque immutable text IDs, new IDs may be UUID; preserve product IDs `1`–`12`. UTC timestamps, physical encoding pending. Explicit NOT NULL including PKs. Below `?` means nullable; all other fields required. PK and unique constraints explicit. Server generates timestamps/IDs; do not infer SQL defaults from logical timestamps.

| Table       | Columns and constraints                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| categories  | id PK; name; name_key UNIQUE normalized nonempty not `all`; archived_at?; created_at; updated_at                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| products    | id PK; category_id FK; name; description; image_url; price_minor positive; currency USD; stock_quantity integer 0–10000 default 0; rating 0–5; reviews_count nonnegative integer; version nonnegative integer default 0; archived_at?; created_at; updated_at                                                                                                                                                                                                                                                                                                                                  |
| users       | id PK; email_normalized UNIQUE; first_name; last_name; password_hash; role CUSTOMER default or ADMIN; deactivated_at?; created_at; updated_at                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| sessions    | id PK; user_id FK; token_hash UNIQUE; created_at; expires_at > created_at; revoked_at?                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| carts       | id PK; user_id? FK UNIQUE; guest_token_hash? UNIQUE; guest_expires_at?; version nonnegative default 0; created_at; updated_at                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| cart_items  | cart_id FK + product_id FK composite PK; quantity integer 1–100; updated_at                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| orders      | id PK; order_number UNIQUE; user_id? FK; status; checkout_key UNIQUE globally; checkout_subject_hash; checkout_request_hash; checkout_cart_id_snapshot (no FK); checkout_cart_version nonnegative; customer_first_name; customer_last_name; customer_email; customer_phone; shipping_address_line; shipping_city; shipping_state; shipping_postal_code; currency USD; subtotal_minor positive; tax_rate_bps fixed 1000; tax_minor; shipping_minor fixed 0; total_minor; guest_access_expires_at?; created_at; completed_at?; completed_by_user_id? FK; cancelled_at?; cancelled_by_user_id? FK |
| order_items | order_id FK + product_id FK composite PK; product_name_snapshot; category_name_snapshot; quantity integer 1–100; unit_price_minor positive; line_total_minor = quantity × unit_price_minor                                                                                                                                                                                                                                                                                                                                                                                                     |
| payments    | order_id PK/FK; simulation_reference UNIQUE; result APPROVED or REJECTED immutable; amount_minor positive; currency USD; rejection_code? only for REJECTED and required then; processed_at; voided_at? only APPROVED                                                                                                                                                                                                                                                                                                                                                                           |

Relationships: Category 1:N Product; User 1:N Session; User optional 1:1 Cart; Cart 1:N CartItem; Product 1:N CartItem; User optional 1:N Order; Order 1:N OrderItem; Product 1:N OrderItem; Order 1:1 Payment. All FK updates/deletes RESTRICT except cart_items.cart_id ON DELETE CASCADE. No SET NULL. Order actor FKs reference users. No in_stock column, separate inventory, role, address, review, payment history or status history entity. Technical singleton `_shophub_system_state` and migration journal are not domain entities.

Cart ownership CHECK: either user_id present and guest fields null, or user_id null and both guest fields present. Order statuses CONFIRMED, PAYMENT_FAILED have neither completion nor cancellation fields; COMPLETED requires completion actor/time only; CANCELLED requires cancellation actor/time only. Guest access expiry present exactly for guest orders. Payment effective VOIDED derived from approved result and voided_at. No PAN/CVV.

Indexes in addition to PK/unique: products(category_id, archived_at, name), sessions(user_id), cart_items(product_id), order_items(product_id, order_id), orders(user_id, created_at, id), orders(status, created_at, id). Physical index/constraint names pending. Enforce integer types/ranges, nonempty required strings, valid chronological dates. SQLite affinity may coerce numeric strings; API must reject strings, booleans and fractions, accept integral numeric 1.0. STRICT table choice pending. Cross-table rules require services and transactions.

Money: USD only, integer cents, positive product price, nonnegative monetary values otherwise, JS safe integer maximum 9007199254740991; guard intermediates and totals. Tax 10% half-up once per order: floor((subtotal+5)/10) with safe arithmetic; shipping zero. Historical totals immutable. Commercial price cap beyond technical limit not approved.

## 4. REST API and HTTP contracts

Business prefix `/api/v1`; operational routes `/api/health`, `/api/openapi`. Direct object responses, paginated `{items,pagination}`, RFC 9457 ProblemDetails, 204 no body. camelCase JSON/operationId, PascalCase schemas, English enums. Opaque IDs 1–128 alphanumeric/underscore/hyphen; RFC3339 UTC timestamps. Strict types, reject unknown/immutable fields and empty PATCH with 422; null only when explicitly allowed. Names 1–160, description 1–5000, email trimmed/lowercase max254, personal names 1–80, image URL max2048 and final security allowlist below.

Headers: JSON Content-Type for bodies, optional Accept, Idempotency-Key for checkout, server X-Request-Id on responses, no-store, Location on creation, Set-Cookie as appropriate. Mutations require CSRF controls in section 6. Statuses 200/201/204, 400 malformed, 401 missing/invalid auth, 403 forbidden, 404 absent/concealed, 405 with Allow, 409 conflict, 413 too large, 415 media type, 422 validation, 429 rate limit with Retry-After, 500 unexpected, 503 unavailable. Explicit versions rather than 412. ProblemDetails: type,title,status,detail,instance,code,requestId; optional errors with location/path JSON pointer/code/message, conflicts and versions. Never leak secrets.

Pagination page=1, pageSize=20 max100, totalPages=0 for empty, out-of-range page empty 200. Reject duplicate/unknown query fields. AND filters, literal search, inclusive price limits, createdFrom inclusive/createdTo exclusive. Visibility ACTIVE default except inventory ALL; ARCHIVED/ALL admin only. Availability IN_STOCK/OUT_OF_STOCK. Order scope mine default, all admin only, userId only scope all. Sort products name/-name/priceMinor/-priceMinor/-rating; categories name/-name; inventory name/stockQuantity/-stockQuantity; users createdAt/-createdAt/email/-email; orders createdAt/-createdAt. Stable id ASC tie; offset pagination not snapshot.

### 4.1 Complete operation catalog

P = public (guest or authenticated); A = ADMIN; S = valid account session; C = own cart context; M = authenticated pending merge capability; O = owner/admin/scoped guest order access. J = JSON body; K = idempotency key. All mutations require origin/header checks, including bodyless operations. Paths below relative to /api/v1 unless explicitly /api/health or /api/openapi.

|   # | Method and path                         | operationId              | Access                          | Input                                     | Success                                             |
| --: | --------------------------------------- | ------------------------ | ------------------------------- | ----------------------------------------- | --------------------------------------------------- |
|   1 | GET `/products`                         | `listProducts`           | P; A for archived visibility    | `ProductQuery`; no body                   | 200 `Page<ProductPublic>` or `Page<ProductAdmin>`   |
|   2 | GET `/products/{productId}`             | `getProduct`             | P; A for archived               | None                                      | 200 `ProductPublic` or `ProductAdmin`               |
|   3 | POST `/products`                        | `createProduct`          | A                               | `CreateProduct`                           | 201 `ProductAdmin`                                  |
|   4 | PATCH `/products/{productId}`           | `updateProduct`          | A                               | `UpdateProduct`                           | 200 `ProductAdmin`                                  |
|   5 | POST `/products/{productId}/archive`    | `archiveProduct`         | A                               | `ExpectedVersion`                         | 200 `ProductAdmin`                                  |
|   6 | DELETE `/products/{productId}`          | `deleteProduct`          | A                               | Required query `expectedVersion`; no body | 204                                                 |
|   7 | GET `/categories`                       | `listCategories`         | P; A for archived visibility    | `CategoryQuery`; no body                  | 200 `Page<CategoryPublic>` or `Page<CategoryAdmin>` |
|   8 | GET `/categories/{categoryId}`          | `getCategory`            | P; A for archived               | None                                      | 200 `CategoryPublic` or `CategoryAdmin`             |
|   9 | POST `/categories`                      | `createCategory`         | A                               | `CreateCategory`                          | 201 `CategoryAdmin`                                 |
|  10 | PATCH `/categories/{categoryId}`        | `updateCategory`         | A                               | `UpdateCategory`                          | 200 `CategoryAdmin`                                 |
|  11 | POST `/categories/{categoryId}/archive` | `archiveCategory`        | A                               | None                                      | 200 `CategoryAdmin`                                 |
|  12 | DELETE `/categories/{categoryId}`       | `deleteCategory`         | A                               | None                                      | 204                                                 |
|  13 | GET `/inventory`                        | `listInventory`          | A                               | `InventoryQuery`; no body                 | 200 `Page<InventoryItem>`                           |
|  14 | GET `/inventory/{productId}`            | `getInventory`           | A                               | None                                      | 200 `InventoryItem`                                 |
|  15 | PUT `/inventory/{productId}`            | `setInventory`           | A                               | `SetInventory`                            | 200 `InventoryItem`                                 |
|  16 | POST `/auth/register`                   | `register`               | Guest                           | `RegisterRequest`                         | 201 `UserSelf`                                      |
|  17 | POST `/auth/login`                      | `login`                  | Guest; optional guest context   | `LoginRequest`                            | 200 `LoginResult`; session cookie                   |
|  18 | POST `/auth/logout`                     | `logout`                 | P; optional session             | None                                      | 204                                                 |
|  19 | GET `/users/me`                         | `getCurrentUser`         | S; own                          | None                                      | 200 `UserSelf`                                      |
|  20 | PATCH `/users/me`                       | `updateCurrentUser`      | S; own                          | `UpdateProfile`                           | 200 `UserSelf`                                      |
|  21 | GET `/users`                            | `listUsers`              | A                               | `UserQuery`; no body                      | 200 `Page<UserAdmin>`                               |
|  22 | GET `/users/{userId}`                   | `getUser`                | A                               | None                                      | 200 `UserAdmin`                                     |
|  23 | PATCH `/users/{userId}`                 | `updateUser`             | A                               | `UpdateUser`                              | 200 `UserAdmin`                                     |
|  24 | PUT `/users/{userId}/role`              | `setUserRole`            | A                               | `SetUserRole`                             | 200 `UserAdmin`                                     |
|  25 | POST `/users/{userId}/deactivate`       | `deactivateUser`         | A                               | None                                      | 200 `UserAdmin`                                     |
|  26 | GET `/cart`                             | `getCart`                | C; secure bootstrap allowed     | None                                      | 200 `Cart`                                          |
|  27 | POST `/cart/items`                      | `addCartItem`            | C                               | `AddCartItem`                             | 200 `Cart`                                          |
|  28 | PATCH `/cart/items/{productId}`         | `setCartItemQuantity`    | C                               | `SetCartItemQuantity`                     | 200 `Cart`                                          |
|  29 | DELETE `/cart/items/{productId}`        | `removeCartItem`         | C                               | Required query `expectedVersion`          | 200 `Cart`                                          |
|  30 | DELETE `/cart/items`                    | `clearCart`              | C                               | Required query `expectedVersion`          | 200 `Cart`                                          |
|  31 | GET `/cart/summary`                     | `getCartSummary`         | C                               | None                                      | 200 `CartSummary`                                   |
|  32 | GET `/cart/merge`                       | `getPendingCartMerge`    | S; M if pending                 | None                                      | 200 `PendingMerge`                                  |
|  33 | PATCH `/cart/merge/items/{productId}`   | `reducePendingMergeItem` | M                               | `ReduceMergeItem`                         | 200 `PendingMerge`                                  |
|  34 | DELETE `/cart/merge/items/{productId}`  | `removePendingMergeItem` | M                               | Required query `expectedVersion`          | 200 `PendingMerge`                                  |
|  35 | DELETE `/cart/merge/items`              | `clearPendingMergeItems` | M                               | Required query `expectedVersion`          | 200 `PendingMerge`                                  |
|  36 | POST `/cart/merge`                      | `retryCartMerge`         | S; M if pending                 | `RetryMerge`                              | 200 `MergeResult`                                   |
|  37 | POST `/cart/checkout-confirmation`      | `confirmCheckout`        | C                               | `ConfirmCheckout`                         | 200 `CheckoutConfirmation`                          |
|  38 | POST `/orders`                          | `checkout`               | C; K; original actor for replay | `CheckoutRequest`                         | 201 `CheckoutResult`; replay 200 same schema        |
|  39 | GET `/orders`                           | `listOrders`             | S; A for all                    | `OrderQuery`; no body                     | 200 `Page<OrderSummary>`                            |
|  40 | GET `/orders/{orderId}`                 | `getOrder`               | O                               | None                                      | 200 `Order`                                         |
|  41 | POST `/orders/{orderId}/cancel`         | `cancelOrder`            | S; owner or A                   | None                                      | 200 `Order`                                         |
|  42 | POST `/orders/{orderId}/complete`       | `completeOrder`          | A                               | None                                      | 200 `Order`                                         |
|  43 | GET `/api/health`                       | `getHealth`              | P                               | None                                      | 200 `Health`                                        |
|  44 | GET `/api/openapi`                      | `getOpenApiDocument`     | P                               | None                                      | 200 OpenAPI document                                |

### 4.2 DTOs and operation-specific rules

- ProductPublic: id,name,description,priceMinor,currency,category,imageUrl,inStock,rating,reviewsCount. ProductAdmin adds version,archivedAt,createdAt,updatedAt. CategoryPublic id/name; CategoryAdmin adds archive/timestamps. ADMIN receives admin DTO even for active resources. CreateProduct name,description,priceMinor,categoryId,imageUrl, optional rating/reviewsCount default0; stock starts zero. UpdateProduct expectedVersion and at least one editable catalog field. Archive expectedVersion, repeated archive no-op; delete expectedVersion query, no body. Physical deletion permitted active or archived only without dependencies. Category create/update name; reserved All (trim/case-insensitive) 422 RESERVED_CATEGORY_NAME; duplicate409 CATEGORY_NAME_CONFLICT. Category archive only after active products reassigned/archived; delete only no products. No unarchive.
- InventoryItem: productId,productName,categoryId,archived,stockQuantity,inStock,returnableQuantity,maximumAllowedStock,version. SetInventory stockQuantity and expectedVersion. Outside range422; capacity or revision409. No public capacity exposure.
- RegisterRequest firstName,lastName,email,password; CUSTOMER only, reject role/status/id, no auto login. LoginRequest email/password. LoginResult user and cartMerge status NOT_NEEDED/MERGED/PENDING, reason null/QUANTITY_LIMIT/RETRY_REQUIRED and conflicts. Generic invalid credentials401. Register/login valid existing session409 ALREADY_AUTHENTICATED. Logout204 even absent. UserSelf id,firstName,lastName,email,role,createdAt,updatedAt; UserAdmin adds status,deactivatedAt. Profile/admin update only permitted profile fields; role PUT separate; deactivate POST separate. No password reset, reactivation or physical user delete.
- Cart id nullable,version,items,updatedAt nullable; empty Account Cart may be represented logically with version0 and no DB row, while Secure Bootstrap persists an empty Guest Cart before issuing its Guest Cart Credential. A Guest Cart Credential is authorized only when its hash and expiry match a valid persisted Guest Cart; it never creates a cart implicitly. Item includes product details/archive,quantity,current price/currency,availableQuantity=min(stock,100),lineTotal nullable,issues. AddCartItem productId,quantity 1–100,expectedVersion; SetCartItemQuantity quantity 0–100,expectedVersion; zero removes; delete/clear expectedVersion query. Effective change increments cart version; no-op does not. First Guest AddCartItem uses the previously persisted empty cart; Account Cart first-add creation remains unchanged. Removing the last Guest item and Clear Cart preserve the persisted empty Guest Cart and valid credential. PendingMerge includes source/target versions and conflicts; corrections reduce only; RetryMerge uses source/target versions. Missing pending context GET NONE, retry NO_PENDING_SOURCE200; missing correction resource404. ConfirmCheckout `{summaryToken,idempotencyKey}`; CheckoutConfirmation signed token and expiry. No stock reservation.
- CheckoutRequest confirmationToken, customer firstName,lastName,email,phone, shipping address,city,state,zipCode, payment scenario APPROVED/REJECTED. Phone10 digits, zip5, address1–200, city/state1–100. No card, userId, items, prices or totals input. OrderItem productId,name,unitPriceMinor,quantity,lineTotalMinor. PaymentOutcome reference,result,amountMinor,currency,rejectionCode,processedAt; Payment adds effective status and voidedAt. CheckoutResult orderId,orderNumber,original status CONFIRMED or PAYMENT_FAILED,createdAt,totals,original payment. OrderSummary id,orderNumber,status,createdAt,totalMinor,currency,itemCount (sum quantities),paymentStatus. Order full userId nullable,customer,shipping,items,totals,payment,timestamps. Original checkout result immutable; GET returns current state. Both approved and rejected checkout201, replay200. Cancel repeated cancelled200; completed/failed409. Complete only CONFIRMED; repeated complete409.
- Health200 UP or503 DB DOWN/NOT_READY, read-only no creation or secrets. OpenAPI 3.1.2 public document, reusable schemas/headers/errors/tags, cookie apiKey schemes SessionAuth/GuestCartAuth/PendingMergeAuth/GuestOrderAuth, documented RBAC. Same-origin Swagger UI progressively in Phase05; browser manages HttpOnly cookies, not manual Authorize token. No extra Payments/Sessions/admin API.

Common business codes include REVISION_CONFLICT, CATEGORY_ARCHIVED, CATEGORY_HAS_ACTIVE_PRODUCTS, ENTITY_IN_USE, INVENTORY_CAPACITY_EXCEEDED, EMAIL_ALREADY_EXISTS, LAST_ACTIVE_ADMIN_REQUIRED, PRODUCT_ARCHIVED, STOCK_INSUFFICIENT, CART_QUANTITY_LIMIT_EXCEEDED, MERGE_REDUCTION_REQUIRED, CART_MERGE_LIMIT_EXCEEDED, CART_EMPTY, CONFIRMATION_EXPIRED, CONFIRMATION_STALE, CONFIRMATION_KEY_MISMATCH, PRICE_CHANGED, MONEY_LIMIT_EXCEEDED, IDEMPOTENCY_KEY_REUSED, INVALID_ORDER_STATE. Strict money invalid type422 INVALID_TYPE, out of range422 OUT_OF_RANGE. Security codes below. Exact per-field OpenAPI schema implementation remains Phase05; do not infer new contract fields from abbreviated DTO descriptions.

## 5. Business logic and transactions

Route Handler parses transport/schema/actor, invokes one service, maps DTO/status/headers/cookies/errors. No SQL or transaction ownership in handlers. Services own authoritative authorization, invariants and transaction boundaries; repositories use supplied transaction context, parameterized SQL and conditional writes. No nested implicit transactions or circular dependencies. Crypto/parse outside short write transaction where safe; revalidate mutable auth and business state inside. Log/map after commit; no reuse of failed transaction. Bounded safe whole-transaction retry on SQLITE_BUSY then503; validate SQLITE_LOCKED behavior. Use extended SqliteError.code + operation context + independent evidence, never parse SQL error messages. Known duplicate/FK conflicts map to domain errors; unexpected constraint/ID collision500. Concurrent cart creation reread; checkout unique collision rollback then fresh replay lookup.

Catalog: active stock0 visible nonbuyable; archived hidden public/nonbuyable. Active product requires active category. Archive preserves stock/history. Inventory is Product stock. Invariant for each product including archived: `stock_quantity + sum(quantity in CONFIRMED orders) <= 10000`. Admin maximum = 10000 minus returnable units, recalculate in transaction. Checkout and cancellation preserve sum, completion frees capacity. External inconsistency blocks cancellation atomically; correct inventory explicitly, never clip restoration. Every effective stock change increments product.version once per product in same transaction; no-op/rejected/replay/repeated cancel/complete do not increment. Rollback reverses version. Product catalog/archive and inventory use expectedVersion; category/user profile last accepted wins.

Cart: one active account cart, guest capability separate, DB authoritative, React Context presentation, no migration of old localStorage. Ordinary add/increase <= current stock and100; later stock change/merge may exceed stock, block checkout, reductions allowed. Archived lines visible but nonbuyable; price changes require reconfirmation. Merge sums quantities atomically, no stock effects, source deleted/revoked on success. If any sum >100, login succeeds, both carts unchanged, pending source securely retained; explicit reductions/removals and retry, no partial merge/clipping. Logout preserves private cart and starts separate guest context. No arbitrary cartId selection or ADMIN access to other carts.

Checkout: client generates UUID idempotency key before confirmation; summary and confirmation bind actor/cart/version/content/current prices/totals, confirmation additionally binds key. New attempt requires valid confirmation, current cart and prices/stock. Global unique checkout_key; validate actor ownership before fingerprint, canonical request hash includes confirmation token and excludes requestId. Existing same actor/content replay200 original result even if confirmation expired/cart changed/order cancelled; different content409, different actor404, missing required identity401. Concurrent same key one201 other200; transient503 retry same key. Location and Idempotency-Replayed true/false. Key retained with order. New attempt after failed payment uses new summary/key/confirmation. Confirmation key mismatch409. No repeated stock/cart effects or clearing newly added items.

Approved payment: atomically persist order/items/payment, decrement stock, clear purchased cart, status CONFIRMED. Rejected: persist PAYMENT_FAILED order/items/payment, retain cart and stock. Technical failure rolls back all. Local deterministic simulator, no external calls or card data. Guest read capability issued after commit. CONFIRMED -> COMPLETED (ADMIN only, no stock/payment change) or CANCELLED (owner CUSTOMER or ADMIN any including guest, restore historical quantities even archived, void approved payment, no cart rebuild). PAYMENT_FAILED, COMPLETED, CANCELLED terminal. Concurrent cancel/complete one wins. Repeated cancel no effects. Guest cannot cancel/history; no email linking. History includes all states. No ordinary deletion of users/orders/payments; archive/deactivate instead.

Logs structured safe requestId,operationId,actor reference,code,commit/rollback,duration,retries,sanitized constraint; no secrets, raw SQL values, bodies, hashes or stack in responses. Fail closed Phases04–06: protected routes absent or temporary503, no fixed actor/test header/client role/bypass, including guest protected capabilities. Internal test doubles only.

## 6. Authentication, authorization and security

Opaque persistent sessions: random32-byte base64url token, purpose/generation HMAC-SHA256 hash in DB. Current role/status every request and inside mutations. New token login, no fixation; multiple independent sessions; logout current, deactivate all atomically. Public registration CUSTOMER only. Password 15–128 Unicode characters max512 UTF8 bytes, exact spaces/no trim/normalization/composition/truncation/rotation. Argon2id node-argon2 memory19456KiB,time2,parallelism1,salt16,hash32 PHC; no pepper. Dummy hash nonexistent/inactive; verify outside transaction then revalidate. No recovery/MFA/email verification. Registration duplicate409 enumeration accepted. In-memory bounded TTL rate limits login10/email/15min and60/IP/15min, register10/IP/15min; hashing concurrency2 bounded queue, saturation503; 429 Retry-After, no permanent lock, process reset accepted, single instance only.

Cookies HttpOnly, host-only, Path=/, SameSite=Lax, Secure HTTPS, Max-Age remaining, delete same attributes. HTTPS names `__Host-shophub_session`, `__Host-shophub_guest`, `__Host-shophub_cart`, `__Host-shophub_merge`, `__Host-shophub_order_<orderId>`; HTTP local names without \_\_Host- prefix, Secure false; only configured family accepted. No localStorage credentials/roles. Playwright/Postman real cookie jar, storageState sensitive. Session absolute expiry no idle/sliding/refresh. Cleanup hourly batches/startup maintenance as explicitly scheduled, never health or implicit lifecycle startup.

Guest identity separate from guest cart credential, signed purpose/nonce/guestId; no email/IP fingerprint. GET cart Secure Bootstrap persists an empty Guest Cart before issuing its Guest Cart Credential; every authorized Guest Cart Credential must match a valid persisted Guest Cart. Secure Bootstrap over a valid existing Guest Cart does not create another cart, and Guest Identity recovery does not change its content or version. First Guest AddCartItem uses the persisted cart; mutations never perform implicit Secure Bootstrap. Removing the last Guest item and Clear Cart preserve the empty persisted Guest Cart and credential. Account Cart creation during first add remains unchanged. Login creates session and acquires source in short transaction by conditional rotation to merge-only capability, invalidating old ordinary guest cart access; signed pending context binds sourceCartId,userId,sessionId,capability,generation,expiry. Merge own transaction; only one concurrent login acquires. Pending context must persist before reporting pending. Lost successful merge response does not duplicate; lost pending response source inaccessible until cleanup, no cross-session recovery. Logout clears received guest identity/cart/merge/order cookies, revokes session, pending source inaccessible until expiry, private cart preserved.

Signed JWS HS256 via jose, strict alg/issuer/audience/claims/generation, purpose-separated HKDF-SHA256 keys from master key, no PII. Summary and confirmation bind actor/cart/version/digest/prices/totals/USD/tax/iat/exp, confirmation also key. No confidentiality claim. Clock tolerance5s candidate pending validation. Stable historical subject key independent of generation (AD-060), e.g. `shophub/checkout-subject/v1`; canonical subjects `v1:account:<userId>` and `v1:guest:<guestId>`, role excluded, HMAC-SHA256 constant-time comparison. Physical hash encoding pending. Guest order read signed purpose/orderId/guestId/scope/generation/iat/exp matches order subject and fixed deadline; no new DB column. Replay requires original actor, not read cookie; guest read token cannot authorize checkout/history/cancel/complete. Guest read deadline fixed at creation; reissue capped by identity expiry and deadline, replay after deadline still200 if original identity valid, no read cookie. Manage at most10 received order cookies per browser/env (best effort under concurrency), remove invalid/expired/wrong generation, evict oldest signed issuedAt when new distinct exceeds cap; reissue same replaces. No individual revocation of copied guest read token until expiry/reset. No email ownership or account linking.

### 6.1 Credential precedence and RBAC

Central policy, service authoritative resource ownership, revalidate current session/role/status inside writes. Frontend guards UX only. Valid session selects account cart/new checkout. Invalid session mutation401 except fresh login and logout cleanup; register invalid session401 logout first. Public read invalid session public only; protected reads401 except guest order concealment. Irrelevant invalid guest cookie ignored if session authorizes. Pending merge requires matching session+capability+DB hash; invalid401, foreign404, consumed retry200 NO_PENDING_SOURCE. Guest order detail admin any, owner account, or valid scoped guest order credential even with valid session; examine only matching order cookie. Invalid guest order access404.

Replay precedence: account order valid original session200, other account404, absent session401. Guest order valid original guest identity200 with or without valid account session; absent session and absent/invalid/expired identity401; foreign valid identity404; valid account session but missing/invalid/foreign guest identity404; invalid session blocks replay401 even with original guest identity. Role no override. New checkout uses session precedence. Login valid session409; expired/revoked/absent session can authenticate, invalid guest cart does not block login. Logout204 after CSRF.

GET cart ordinary valid session or guest cart read no bootstrap/CSRF. Issuing credentials requires origin/header checks. Invalid/expired/revoked guest cart secure bootstrap401 may clear cookies; repeat secure GET creates new context, no recovery. Valid guest cart with missing/invalid identity ordinary read allowed; secure bootstrap replaces identity without changing cart or recovering orders. Valid identity without cart bootstrap persists a new empty Guest Cart and issues its Guest Cart Credential, while retaining the valid identity. Missing credentials bootstrap persists an empty Guest Cart before issuing both credentials. Invalid session+guest cart401, logout then retry. GET summary no bootstrap, missing context401.

Last active ADMIN protection transactional: self-demotion/deactivation allowed only with another active ADMIN, no-op role same allowed, inactive not counted. Role changes immediate without session replacement; deactivate revokes all sessions. Function denial403, foreign/missing resource404, missing required auth401. Private challenges `ShopHubSession realm="ShopHub"` and `ShopHubGuest realm="ShopHub"`; no fake Bearer; interoperability pending. Security codes INVALID_CREDENTIALS, AUTHENTICATION_REQUIRED, FORBIDDEN, RESOURCE_NOT_FOUND, ALREADY_AUTHENTICATED, EMAIL_ALREADY_EXISTS, VALIDATION_ERROR, CSRF_VALIDATION_FAILED, ORIGIN_NOT_ALLOWED, REQUEST_TOO_LARGE, LAST_ACTIVE_ADMIN_REQUIRED, RATE_LIMIT_EXCEEDED, SERVICE_UNAVAILABLE, INTERNAL_ERROR. Guest read404 no challenge if no other valid auth.

### 6.2 Transport and browser security

SameSite Lax + exact canonical Origin (scheme/host/port) or valid Referer fallback + `X-ShopHub-Request: 1` + JSON when body. All mutations including auth/replay/merge and GET cart credential bootstrap. Wrong/null/malformed/multiple Origin403, no fallback if invalid, absent both403, contradictory403. Sec-Fetch-Site cross-site/same-site reject; absent not exemption. No external CORS, preflight no business. Browser/Swagger same origin; API tools explicitly send Origin/header and cookie jar. Host allowlist, trusted proxy disabled default, known proxy overwrites forwarded headers and isolates direct path, reliable IP trust pending. HTTP local/isolated CI only, HTTPS secure cookies. Error order transport→origin→header→auth→function→ownership→business→technical.

Body actual bytes before parse auth8KiB/general64KiB, reject body on bodyless routes, proxy limits align. Parameterized SQL, sort allowlist, React escaping, strict DTOs, safe logs, lockfile/advisory checks. CSP nonce scripts no unsafe-inline/eval production, object/base/frame none, form/connect self, dev HMR exception, inline style exception existing layout, XFO DENY, nosniff, referrer strict-origin-when-cross-origin, permissions camera/mic/geolocation off, HSTS HTTPS only no automatic preload/subdomains. Validate Next/Swagger hydration and dynamic rendering. Product images HTTPS images.unsplash.com only, no userinfo/other port/host/scheme; restrict path/query and align next/image remotePatterns and direct optimizer; maximumRedirects0, dangerous local IP/SVG false, no service download/credential forwarding. Review Next version advisories/DNS/resource limits.

## 7. Admin dashboard

Ten routes: `/admin`, `/admin/products`, `/admin/products/new`, `/admin/products/[productId]/edit`, `/admin/categories`, `/admin/inventory`, `/admin/users`, `/admin/users/[userId]`, `/admin/orders`, `/admin/orders/[orderId]`. Six areas Overview, Products, Categories, Inventory, Users, Orders. Nested shell identity/nav/Back to Store/logout/breadcrumbs/responsive. Public Header Admin link role only; preserve existing test IDs. Reuse existing components, no speculative dependencies.

Overview eight parallel paginated metadata requests (active products/categories, out-of-stock active products, active users, four order statuses); page1/pageSize1, totalResults, links to filtered lists, partial errors, no polling/full collections. Out-of-stock query availability=OUT_OF_STOCK&visibility=ACTIVE. Products list/edit/create pages; category create/edit dialogs; inventory absolute stock dialog with current/returnable/max/version; users profile/role/deactivate separate; orders list scope all and detail historical snapshots/payment, guest actor derived userId. CONFIRMED cancel/complete only. Destructive confirmations; physical product/category delete active or archived only backend dependency check; product expectedVersion query. Conflict409 preserve draft, reread current state/version, explicit resubmit, no auto retry. No analytics/export/history movement/order edit/reactivation/password reset/user delete/shipping/unarchive.

Server layout initial guard via central auth facade, not DB or loopback. Client relative REST fetch, same-origin credentials, Accept JSON, Content-Type if body, mutation header, RFC9457 parser, AbortController, URL-driven filters/pagination, local form state, no persistent private cache or optimistic destructive updates, no Server Actions. Guest/invalid session redirect login safe local returnTo; CUSTOMER403/store. FORBIDDEN suspend actions and GET users/me once; no ADMIN exit,401 recovery, still ADMIN show denied requestId, verification failure block/manual retry. CSRF/origin error not role inference. 401 clear private UI, one protected logout;204 confirms cleanup then login, failure exit recovery/manual retry, no loop. Self-demotion store signed in CUSTOMER; self-deactivation cleanup and signed out. Layout may persist until REST detects change.

Accessible semantic nav/h1/table/caption/labels/aria-describedby/status/alert/dialog focus; prefer role/label/text locators. Stable dynamic test IDs: admin-products-table, admin-product-row-{productId}, admin-product-edit-{productId}, admin-inventory-row-{productId}, admin-user-row-{userId}, admin-order-row-{orderId}, admin-error-code, admin-success-message. Exact UI filters/metadata, login route/returnTo, responsive behavior, accessible dialog and English messages implementation details.

## 8. Data lifecycle and test data

Explicit `db:migrate -> db:security:init -> db:seed -> db:verify -> start`. No implicit DB creation/migration/seed/repair/rotation at startup. Migration immutable versioned SQL, app stopped/exclusive, validate identity/schema/history, reject pending/newer/failed, no drizzle-kit push operationally. Verify DDL atomicity. `_shophub_system_state` technical singleton tracks environment/instance/database identity, masterKeyId, active generation ID/epoch, baselineVersion, initializationStatus REQUIRED|READY, initializationCompletedAt (physical names pending). Initial migration REQUIRED, seed READY same transaction, failure REQUIRED. Startup read-only compatible schema+READY+active ADMIN+no maintenance marker. Explicit seed detects drift; ordinary startup does not compare baseline rows.

Baseline three categories Electronics/Furniture/Sports (IDs1–3), twelve original products IDs1–12 preserve names/descriptions/images/rating/reviews/category. Prices cents in ID order: 29999,39999,4999,24999,34999,19999,3999,15999,12999,2999,14999,4599. Stock20 each except4/9 zero (total200). Active, initial versions, fixed seed timestamps. One ADMIN deterministic ID, default admin@shophub.local, password supplied externally, real Argon2id hash (salt nondeterministic), no CUSTOMER/session/cart/order/payment. 16 functional records. Seed transaction, identical repeat no-op, drift fail no overwrite. Optional fixtures separate.

API-first legitimate auth for test data; offline fixtures only unreachable states/expiry/history, stopped isolated disposable DB, FK enabled, transaction and integrity verification. Direct DB verification read-only preferably snapshot; unique run namespaces. Disposable DB preferred for users/orders; no general delete or test endpoints. Targeted cleanup bounded online batches, no rotation, expired/revoked sessions (retention pending), expired guest/pending carts cascade, preserve account carts/orders/payments. FK purge order Payment→OrderItem→Order→CartItem→Cart→Session→Product→Category→User; verify physical. Last admin protected except offline reset.

Portable Node/TS CLI commands db:migrate, db:security:init, db:seed, db:reset, db:restore-baseline, db:cleanup -- <scope>, db:verify recommended, db:backup/db:restore optional recommended. Full reset offline empty migrated schema and new generation, REQUIRED until seed. Baseline restore staged fresh DB migrate/seed/verify before replace, quarantine previous. Backup offline simplest or SQLite Online Backup API, never copy lone active WAL DB; manifest checksum/schema/date/context/app version/master-key identifier/origin generation, no secrets, restrict PII. Restore staged offline integrity_check+foreign_key_check, older schema migrate/newer reject, matching master key. Preserve users/catalog/account carts/items/orders/items/payments/stock/idempotency; delete sessions and guest/pending carts. Rotate generation, guests lose historical read/replay, account new login restores ownership/replay. Stable historical subject key unchanged.

Recovery protocol: stop/exclude app; durable maintenance marker operation ID/type/phase; create pending new generation; stage DB; validate checksum/key ID/integrity/FK/schema, migrate if allowed; cleanup transaction; verify readiness/admin/invariants; close connections, replace DB on same filesystem with previous quarantine; promote generation; final pair validation; remove marker; startup. Failure marker blocks startup; recover pending or new generation, even rollback to old DB must use new generation, never reactivate retired generation. No cross-filesystem/SQLite atomicity assumption. Validate durability/fsync/rename/permissions/exclusion/WAL/fault injection. Coherent rollback of entire bundle cannot be detected without external monotonic state (accepted).

## 9. Environment and configuration

NODE_ENV belongs to Next; SHOPHUB_ENV development/qa/ci, Docker deployment mechanism not environment. Typed immutable server-only config; Next precedence process > .env.$NODE_ENV.local > .env.local except test > .env.$NODE_ENV > .env; CLI same loader @next/env explicit dependency if directly imported. .env.example placeholders, ignore real env and .shophub/. No NEXT_PUBLIC secrets. Validate before DB, redact errors, seed-only subset.

| Variable                       | Contract                                     |
| ------------------------------ | -------------------------------------------- |
| SHOPHUB_ENV                    | required development/qa/ci                   |
| SHOPHUB_INSTANCE_ID            | required slug                                |
| SHOPHUB_DATA_DIR               | optional .shophub/instances/<env>/<id>       |
| SHOPHUB_APP_ORIGIN             | required canonical URL, no path/query        |
| PORT                           | default3000                                  |
| SHOPHUB_AUTH_MASTER_KEY        | required base64 32 random bytes from Phase04 |
| SHOPHUB_SEED_ADMIN_EMAIL       | default admin@shophub.local                  |
| SHOPHUB_SEED_ADMIN_PASSWORD    | seed-only required                           |
| SHOPHUB_TRUST_PROXY            | false default                                |
| SHOPHUB_TRUSTED_PROXY_IPS      | conditional IP/CIDR allowlist                |
| SHOPHUB_LOG_LEVEL              | info default                                 |
| SHOPHUB_SQLITE_BUSY_TIMEOUT_MS | proposed default5000, validate               |
| SHOPHUB_SECURITY_PROFILE       | standard default or qa-short-lived           |

No SHOPHUB_SECURITY_GENERATION env variable; reject obsolete configuration. Bundle: database/shophub.sqlite + wal/shm; state/security-generation and maintenance.json; staging/<operationId>; backups. Relative paths rooted at project, canonicalize, reject escaping symlinks, identity/path/target checks before destructive operations. CI noninteractive only ci+job temporary workspace. Master key per instance stable restart/migrate/seed/cleanup; no auto rekey; lost key restore original or destructive reset. Generation file version/env/instance/database instance ID/random generation ID/epoch/createdAt/MAC canonical with purpose key; DB active ID/epoch match. db:security:init new recognized instance only after migrate before seed, reject existing. Missing/corrupt/foreign/mismatch fail closed. Marker/pending generation→DB reference→replace DB→promote file→validate→remove marker. Backup never restores retired generation file.

Startup: config→canonical paths→key/generation→marker→existing DB no create→identity/schema/baseline→masterKeyId/admin→marker recheck→listen→read-only health. Failure no listen, no repair. Build must not evaluate runtime config prematurely or require DB/secrets.

| Credential                      | standard                                   | qa-short-lived                              |
| ------------------------------- | ------------------------------------------ | ------------------------------------------- |
| Session                         | 24h                                        | 5min                                        |
| Guest identity                  | 30d                                        | 10min                                       |
| Guest cart                      | 30d                                        | 10min                                       |
| Pending merge                   | min(24h, remaining session, original cart) | min(2min, remaining session, original cart) |
| Guest order read fixed deadline | 7d                                         | 10min                                       |
| Summary                         | 10min                                      | 60s                                         |
| Confirmation                    | 5min                                       | 30s                                         |

Guest cart capped by identity; confirmation capped by summary; guest order cookie capped by fixed deadline and identity. Absolute expiry persisted/signed/cookie consistent. Standard default including CI; short explicit qa/ci only, development error; profile changes affect new emissions only. No individual TTL overrides, rate limit unchanged, no HTTP clock/bypass. Internal clock abstraction.

External QA contract: SHOPHUB_SUT_BASE_URL, SHOPHUB_API_BASE_URL derived, SHOPHUB_DB_PATH, SHOPHUB_ADMIN_EMAIL, SHOPHUB_ADMIN_PASSWORD. Real login/cookie jar/CSRF/readiness. Distinct hostnames e.g. dev-default.localhost, qa-manual.localhost, qa-suite-42.localhost and ports; validate Windows/Linux browsers, hosts aliases fallback. Ports alone do not isolate cookies.

## 10. Docker, CI and independent QA

Phase09 implementation: Node24 LTS Debian slim glibc, pin patch/digest; multi-stage npm ci with native toolchain fallback, Next standalone build and compiled operational CLI/migrations/seed, minimal runtime with static/public assets/native addons. Non-root stable UID/GID, HOSTNAME=0.0.0.0, configurable PORT, exec Node PID1, no build secrets/DB, runtime fail closed, SIGTERM readiness/drain/close bounded, Node health probe. Compose optional one service/volume, no separate DB service. Named volume per instance `/var/lib/shophub` entire bundle; staging same FS; validate ownership/permissions/locking. Bind mounts specialized, helper container/snapshot for host DB inspection, no unsafe live WAL copy. Container stop/rebuild/remove preserves volume; volume deletion explicit destructive.

One-off lifecycle containers same image/config/volume; first migrate→security:init→seed→verify→app→health. Upgrade stop/optional backup/migrate new image/verify/start; no automatic old image rollback on changed schema. No implicit entrypoint lifecycle. Backup online only SQLite Backup API, restore offline.

GitHub Actions pull_request/push main, optional manual recovery. Quality & Build (npm ci/lint/typecheck/build), SUT Lifecycle Smoke (ephemeral init/start/health/minimal API/UI smoke/cleanup), Container Validation (build/init/non-root/start/health/shutdown/remove). Legacy tests only after Phase08 validity. Per-job ci instance `ci-<run-id>-<attempt>-<job>-<matrix>`, RUNNER_TEMP or unique volume, unique master key/generation/admin password, canonical loopback origin/port, always cleanup, no reuse, cancel obsolete branch runs. Standard profile default. Artifacts sanitized logs/build/health/image metadata/problem details/request IDs; no DB/WAL/generation/backups/env/cookies/storageState/unsanitized traces/logs. Least privilege contents read, actions SHA, lockfile, base digest, dependency review/audit high/critical policy, image scan before future publication. No pull_request_target or repo secrets for forks, no promote untrusted artifacts; masking not security boundary.

Independent QA: External SUT consume provided URL/API/credentials/readiness, authorized DB access only, no automatic lifecycle/reset/stop/delete. Managed SUT pin ShopHub commit SHA, build local image same runner, isolated owned volume/config/init/start/health/test/teardown; destructive operations only verified owned resources. Local npm run dev remains supported. No latest, registry/public hosting/CD delivery/deployment initially. Future immutable digest/tag if justified. Linux image on Windows; ARM64 optional later.

## 11. Architecture decision ledger

All decisions below approved; descriptions in sections 1–10 are the consolidated rules. Later decisions refine earlier ones, particularly AD-060 stable historical key and environment/security profile corrections.

| ID     | Approved decision                                                                                       |
| ------ | ------------------------------------------------------------------------------------------------------- |
| AD-001 | Original assignment restriction does not apply to ShopHub development; preserve historical instructions |
| AD-002 | Modular Monolith                                                                                        |
| AD-003 | Next.js Route Handlers                                                                                  |
| AD-004 | Layered Architecture                                                                                    |
| AD-005 | SQLite initial persistence                                                                              |
| AD-006 | Drizzle ORM + better-sqlite3                                                                            |
| AD-007 | Preserve Existing Frontend                                                                              |
| AD-008 | Versioned REST API                                                                                      |
| AD-009 | Persistent Shopping Cart                                                                                |
| AD-010 | Customer Order Cancellation                                                                             |
| AD-011 | REST API Endpoint Catalog — 44 Operations                                                               |
| AD-012 | Explicit Business State Transitions                                                                     |
| AD-013 | Unified Public & Administrative API Resources                                                           |
| AD-014 | Last Active Administrator Protection                                                                    |
| AD-015 | Dedicated Inventory Management                                                                          |
| AD-016 | Direct API Response Structure                                                                           |
| AD-017 | RFC 9457 Problem Details                                                                                |
| AD-018 | Explicit Version-Based Concurrency Control                                                              |
| AD-019 | USD-Only Monetary Model                                                                                 |
| AD-020 | Checkout Confirmation & Idempotency Binding                                                             |
| AD-021 | Scoped Guest Order Authorization                                                                        |
| AD-022 | Immediate Role Permission Updates                                                                       |
| AD-023 | OpenAPI 3.1.2 & Integrated Swagger UI                                                                   |
| AD-024 | Service-Owned Transaction Boundaries                                                                    |
| AD-025 | Transaction-Aware Repositories                                                                          |
| AD-026 | Bounded SQLite Contention Retry                                                                         |
| AD-027 | Fail-Closed Security                                                                                    |
| AD-028 | Local Deterministic Payment Simulator                                                                   |
| AD-029 | Context-Aware Database Error Mapping                                                                    |
| AD-030 | Persistent Opaque Session Authentication                                                                |
| AD-031 | Argon2id Password Hashing                                                                               |
| AD-032 | Absolute Session Expiration                                                                             |
| AD-033 | Secure HttpOnly Cookie Strategy                                                                         |
| AD-034 | Purpose-Separated Guest Credentials                                                                     |
| AD-035 | Cryptographically Signed Capability Tokens                                                              |
| AD-036 | Security Generation-Based Reset Invalidation                                                            |
| AD-037 | Bounded Authentication Rate Limiting                                                                    |
| AD-038 | Checkout Replay Independent of Confirmation Expiration                                                  |
| AD-039 | Documented HTTP Authentication Challenges                                                               |
| AD-040 | Centralized Authorization Policies & Transactional Revalidation                                         |
| AD-041 | Purpose-Bound Credential Precedence                                                                     |
| AD-042 | Same-Origin CSRF Protection with Required Request Header                                                |
| AD-043 | Explicit Origin, Host & Trusted Proxy Policy                                                            |
| AD-044 | Transactional Administrative Self-Modification Protection                                               |
| AD-045 | Strict Input Contracts & Bounded Request Processing                                                     |
| AD-046 | Content Security Policy & Safe Product Image Sources                                                    |
| AD-047 | Non-Disclosing Authorization Error Mapping                                                              |
| AD-048 | REST-Backed Admin Dashboard                                                                             |
| AD-049 | Nested Admin Route Shell                                                                                |
| AD-050 | Server-Side Admin Entry Guard with Backend Enforcement                                                  |
| AD-051 | Client-Side REST Resource Controllers                                                                   |
| AD-052 | URL-Driven Paginated Management Views                                                                   |
| AD-053 | Metadata-Derived Overview                                                                               |
| AD-054 | Conflict-Aware Administrative UI                                                                        |
| AD-055 | Deterministic Security Transition UX                                                                    |
| AD-056 | Explicit Database Lifecycle & Fail-Closed Startup                                                       |
| AD-057 | Deterministic, Transactional & Drift-Detecting Baseline Seed                                            |
| AD-058 | API-First Test Data with Isolated Offline Fixtures                                                      |
| AD-059 | Offline Destructive Reset & Staged Baseline Restoration                                                 |
| AD-060 | Generation-Bound Credentials & Stable Historical Subject Hashing                                        |
| AD-061 | SQLite Snapshot Backup & Generation-Safe Restore                                                        |
| AD-062 | Explicit Operational Context & Instance Identity                                                        |
| AD-063 | Centralized Typed Server-Only Configuration                                                             |
| AD-064 | Instance-Scoped Operational Data Bundle & Canonical Path Guarding                                       |
| AD-065 | Environment-Scoped Secret Lifecycle & Master-Key Identity Validation                                    |
| AD-066 | Host-Isolated Local Instances & External QA Configuration Contract                                      |
| AD-067 | Ordered Fail-Closed Startup Configuration Validation                                                    |
| AD-068 | Debian-Based Multi-Stage Standalone Container                                                           |
| AD-069 | Externalized Instance-Scoped Persistent Data Volume                                                     |
| AD-070 | One-Off Containerized Lifecycle Operations                                                              |
| AD-071 | Ephemeral Per-Job CI SUT Provisioning                                                                   |
| AD-072 | Source-Pinned Local Image Strategy for Independent QA                                                   |
| AD-073 | Least-Privilege CI & Sanitized Failure Diagnostics                                                      |

## 12. Implementation readiness and phase boundaries

Phase04 IN PROGRESS: Part 1 Persistence Platform Compatibility is CLOSED. Part 2 Database Foundation is NEXT, beginning with Environment Configuration after analysis and approval. Remaining work includes schema/repositories/migrations, FK/checks/indexes/physical types, WAL/busy timeout/transaction behavior, Argon2id ADMIN seed, master key/ID, generation initialization/rotation/MAC/epoch/marker, canonical paths, lifecycle CLI and integrity. Validate migration failure, seed drift/idempotency, staged replacement/fsync, cleanup order, recovery. No functional login/RBAC/cookies yet.

Phase05: REST/services/contracts/OpenAPI/Swagger, stable subject hashing consumption, health/logging/request IDs, conditional stock, idempotency and contention. Protected capabilities fail closed. Phase06: progressive storefront/admin REST integration, build without secrets, same-origin, no security bypass. Phase07: registration/login/logout/session/guest credentials/RBAC/CSRF/cookies/rate limiting/profiles, validate expiry/clock skew/credential precedence/last admin concurrency, browser/API/Swagger origin/header behavior, CSP/SSRF/body/proxy limits. Phase08: local functional/integration/regression, native dependencies, persistence, concurrency, graceful shutdown, backup/restore/fault injection, external QA contract, build without DB/secrets, accessibility and recovery. Phase09: Docker/GHA native addons/standalone tracing/CLI assets/volume ownership/SIGTERM/container lifecycle/fault injection/forks/teardown/reproducibility. Phase10: SRS, adapted STD and operational/architecture/API/lifecycle documentation.

Accepted limitations: SQLite single writer/local filesystem WAL; in-memory single-process rate limit; downtime for destructive operations; coherent whole-bundle rollback undetectable without external monotonic state; lost master key prevents historical guest ownership recovery; guests lose access after restore; copied guest read tokens not individually revocable; cookie cap best effort and header sizes pending; local HTTP lacks Secure; CSP nonce dynamic rendering/cache and Unsplash dependency; admin shell may be stale until REST detects; overview multiple small requests; named volume host inspection indirect; Linux image initially, ARM64 pending; no public hosting/registry/CD deployment; sensitive backups require protection. Technical validations are not architectural blockers or proof of runtime behavior.

Working agreement: ChatGPT architect/reviewer, Codex implements only approved changes, user runs local validation. One step at a time, analyze/propose/approve/implement/validate; request full diffs, no unapproved tests/dependencies/refactors. Spanish communication/prompts, English repository. New numbered sessions per phase; update roadmap and continuity prompt at closure.

### Source and change control

Consolidated from Phase 03 approved requirements, technical architecture and compatibility reports, revised conceptual model, logical database design, endpoint catalog, API contracts and corrections, business logic and corrections, authentication/RBAC/admin reports and corrections, lifecycle/environment/Docker reports and final reviews. Roadmap v1.1 and Part 7 final approval establish status. This English reference is a consolidation, not a verbatim translation of every report; detailed DTO examples and full error matrices in original approved reports remain supplementary evidence. If a detail is ambiguous or absent, recover the approved report or ask for clarification before implementation; do not invent a new contract. Update this baseline only after explicit approval of changes.

### Phase 07 Part 4 Step 2.4 review note

The Persisted Empty Guest Cart decision was implemented and functionally validated in Phase 07 Part 4 Step 2.4. Secure Bootstrap persists an empty Guest Cart before issuing its Guest Cart Credential; authorized Guest Cart Credentials therefore require a valid persisted Guest Cart, and Guest first-add uses that cart. The cumulative Step 2.4 result was 45/45 PASS, 0 FAIL, 0 BLOCKED. This result covers the executed scenarios only and is not evidence for unexecuted scenarios. Accepted coverage limitations were: no real-time expiry tests; cookie lifecycle validated with curl rather than a browser; Clear Cart validated with a single distinct product in the cart (multi-product cart clearing was not explicitly tested); and stale-version conflicts validated by sequential requests rather than true simultaneous concurrency.

## 13. Phase 04 Part 1 — validated platform and change record

Closed 2026-11-13. Step 1 Compatibility Spike: 34 PASS, one accepted risk (CV31), one deferred validation (CV36 Linux/Docker). Step 2 Dependency Selection & Installation: CLOSED; exact versions installed, incremental diff reviewed, npm tree integrity verified. Step 3 Persistence Platform Validation: 12/12 PASS.

| ID    | Validation                           | Result |
| ----- | ------------------------------------ | ------ |
| PV-01 | Node.js & npm Environment            | PASS   |
| PV-02 | Installed Dependency Versions        | PASS   |
| PV-03 | Dependency Tree Integrity            | PASS   |
| PV-04 | better-sqlite3 Native Module Loading | PASS   |
| PV-05 | SQLite Runtime & Basic Operations    | PASS   |
| PV-06 | Drizzle ORM Integration              | PASS   |
| PV-07 | Drizzle Kit CLI Availability         | PASS   |
| PV-08 | Argon2id Hashing & Verification      | PASS   |
| PV-09 | TypeScript Compatibility             | PASS   |
| PV-10 | Next.js Build Compatibility          | PASS   |
| PV-11 | Application Startup & Smoke Test     | PASS   |
| PV-12 | Final Repository Integrity           | PASS   |

The isolated spike verified migration generation/application and repeat migration, native SQLite operations and Argon2id; the initial TypeScript probe was corrected to use argon2.HashOptions. The repository-local temporary probes verified native loading, SQLite CRUD, WAL, foreign key enforcement, commit/rollback, reopen persistence, integrity_check, Drizzle CRUD and transactions against raw SQLite, CLI version/help, Argon2id PHC parameters and independent salts, and TypeScript compilation. Temporary artifacts were removed. No permanent persistence code or database was created. The final production build and startup passed; the limited smoke covered home, product listing and product details. These checks do not prove future Next.js persistence integration, production security, or Linux compatibility.

Local environment remediation removed conflicting global Node/npm installations and quarantined the residual System32 npm file (not deleted). Official Node/npm/npx resolution was verified in VS Code cmd. No PATH/NVM cleanup was required. Linux/Docker native runtime validation remains deferred to Phase 09.

### Security risk acceptance

Next.js and eslint-config-next were upgraded from 16.0.5 to 16.4.6 following the security review, including React2Shell (CVE-2025-66478). The reported audit changed from 1 Critical, 11 High, 3 Moderate and 1 Low to 0 Critical, 6 High, 8 Moderate and 0 Low. Persistence installation added four Moderate package records attributable to CV31. Final reported npm audit: 0 Critical, 6 High, 12 Moderate, 0 Low (18 package records, not necessarily distinct advisories). No new High or Critical findings were reported during persistence installation.

CV31: GHSA-67mh-4wv8-2f99, Moderate, drizzle-kit 0.31.11 → @esbuild-kit/esm-loader 2.6.5 → @esbuild-kit/core-utils 3.3.2 → esbuild 0.18.20. The vulnerable development server behavior is not required for approved migration operations. Keep Kit in devDependencies, restrict use to approved generate/migrate operations, prohibit Drizzle Studio and esbuild.serve, exclude Kit from persistent runtime where possible. No downgrade, override, prerelease or automatic audit fix. Reevaluate at Phase 09, on a corrected stable release, or on exposure/severity changes.

The 14 residual package records from Next.js remediation are accepted conditionally, not resolved. Six High packages: brace-expansion 1.1.12, flatted 3.3.3, js-yaml 4.1.1, minimatch 3.1.2, picomatch 4.0.3 (development tooling), and source-map-js 1.2.1 (also in runtime dependency tree; prioritize review of GHSA-68fv-2mgg-jv7q). Eight Moderate records: @humanfs/node, ajv, typescript-eslint and five @typescript-eslint packages. Current low exposure assessment is conditional, not proof of non-exploitability. Acceptance assumes controlled local educational use, no public hosting, no new untrusted input formats or artifacts, and isolated least-privilege CI with timeouts and no fork secrets or pull_request_target. Reevaluate no later than Phase 09, or sooner if exposure, direct usage, runner trust, exploitation, severity or available ordinary dependency updates change. CI policy implementation remains in Phase 09; no automatic audit exceptions or zero-audit requirement were approved.

### Known limitations and deferred work

After Next.js remediation, ESLint reported three errors (react-hooks/set-state-in-effect in app/confirmation/page.tsx and context/CartContext.tsx; react/no-unescaped-entities in app/confirmation/page.tsx) and seven unused-import warnings. No pre-upgrade lint baseline exists. Errors and warnings were deferred to Phase 06, with full lint validation in Phase 08; no rules disabled. TypeScript and production build passed. Legacy Playwright full run: 32/39 PASS, seven failures in product listing across browsers; targeted Chromium product listing rerun with one worker: 9/9 PASS without code changes. Timing/concurrency is a hypothesis, not a proven cause. Firefox/WebKit failures were not rerun. Legacy suite is not certified green; traceability and regression validation remain deferred. Next/image missing sizes warnings remain an observation for frontend review. Full simulated checkout smoke passed after Next.js remediation; it was not repeated after persistence installation.

Repository state at Part 1 closure: only package.json and package-lock.json tracked modifications, preexisting untracked docs/ containing Architecture Baseline v1.0, no staged changes reported by Codex, final git diff --check clean. No commit or push performed. Phase 04 remains IN PROGRESS. Part 2 Step 1 Environment Configuration is next. All AD-001–AD-073 remain unchanged.
