# ShopHub — Software Requirements Specification

## 1. Introduction

### 1.1 Purpose

This document defines the functional and non-functional requirements for ShopHub, a full-stack ecommerce System Under Test (SUT). It is the authoritative requirements reference for the current application and provides stable identifiers for future, independent QA and QA Automation projects.

### 1.2 Scope

ShopHub provides a storefront, customer identity and account capabilities, persistent carts and orders, administrative management, a versioned REST API, SQLite persistence, controlled database lifecycle operations, and a Docker/CI runtime.

ShopHub is a QA playground and SUT. It is not an automation framework, a commercial production service, or a hosted deployment platform. Test frameworks and test plans may consume ShopHub through its UI, API, readiness contract, and explicitly authorized data access, but are not part of this SRS.

### 1.3 System Overview

ShopHub is implemented as a Next.js App Router application with TypeScript, React, server-side Route Handlers, a modular service layer, transaction-aware repositories, SQLite, and Drizzle ORM. The storefront and administration UI consume the same application-owned REST and service contracts. Authentication, authorization, CSRF/origin checks, cookies, guest credentials, rate limiting, inventory rules, order transitions, and database lifecycle controls are implemented server-side.

The application supports local development and a standalone Docker runtime. Each runtime instance has an explicit environment, instance identity, data directory, master key, application origin, and operational lock. The application does not implicitly create, migrate, seed, repair, or reset its database at startup.

### 1.4 Requirement Identification Convention

Functional Requirements, Non-Functional Requirements, and Business Rules use the stable identifier format `TYPE-DOMAIN-NNN`. System Constraints use the simplified format `SC-NNN`.

Requirement types using the typed format are:

| Prefix | Meaning |
|---|---|
| FR | Functional Requirement |
| NFR | Non-Functional Requirement |
| BR | Business Rule |

Requirement domains used in this document are:

| Prefix | Meaning |
|---|---|
| AUTH | Authentication |
| USER | User Management |
| RBAC | Role-Based Access Control |
| CAT | Product Catalog |
| CART | Shopping Cart |
| CHK | Checkout |
| ORD | Order Management |
| PAY | Payment |
| INV | Inventory |
| ADM | Administration |
| SEC | Security |
| DATA | Data Lifecycle |
| REL | Reliability |
| USA | Usability |
| ACC | Accessibility |

Numbering starts at `001` for each type/domain combination. Identifiers are unique within this document and are stable traceability keys; future revisions shall not reuse or renumber an identifier that has been removed. System Constraints use `SC` to identify constraints, are numbered consecutively from `SC-001`, and are also unique and stable within the document. For example, `FR-AUTH-001` can be mapped to registration scenarios, `BR-INV-001` can be mapped to stock and availability scenarios, and `SC-001` identifies the SQLite persistence constraint.

## 2. User Roles

| Actor or role | Description |
|---|---|
| Guest | An unauthenticated actor. A guest may obtain a protected guest identity/cart capability through the approved bootstrap flow and may use the guest cart and eligible guest order capabilities. Guest is not a persisted application role. |
| Customer | A persisted user with role `CUSTOMER`. Customers authenticate through a session and may manage their profile, cart, checkout, orders, and eligible order cancellation. |
| Administrator | A persisted user with role `ADMIN`. Administrators authenticate through a session and may access administrative catalog, inventory, user, and order management capabilities subject to server-side authorization. |
| Independent QA consumer | An external project or engineer that uses an authorized ShopHub instance and its published UI/API contract. This actor is not an application role and does not receive automatic lifecycle authority. |

## 3. Functional Requirements

### 3.1 Authentication

| Requirement ID | Requirement |
|---|---|
| FR-AUTH-001 | The system shall allow a guest to register a new customer account using first name, last name, email, and password. |
| FR-AUTH-002 | The system shall normalize and validate registration email addresses and reject invalid or duplicate account data. |
| FR-AUTH-003 | The system shall enforce the configured password policy during registration and seed administration credentials. |
| FR-AUTH-004 | The system shall authenticate a customer or administrator using email and password and create a persistent server-side session on successful login. |
| FR-AUTH-005 | The system shall reject invalid, inactive, expired, malformed, or otherwise unauthorized session credentials. |
| FR-AUTH-006 | The system shall allow an authenticated actor to log out and invalidate the associated session. |
| FR-AUTH-007 | The system shall prevent registration while an already authenticated session is active where the route contract requires an unauthenticated actor. |
| FR-AUTH-008 | The system shall expose authentication failures through the application error contract without exposing passwords, password hashes, master keys, or internal diagnostic values. |
| FR-AUTH-009 | The system shall apply authentication rate limiting to registration and credential verification operations. |

### 3.2 User Management

| Requirement ID | Requirement |
|---|---|
| FR-USER-001 | The system shall provide an authenticated customer with access to their own profile representation. |
| FR-USER-002 | The system shall allow an authenticated customer to update permitted profile fields after server-side validation. |
| FR-USER-003 | The system shall allow an administrator to list users with supported pagination, search, role, status, and sorting filters. |
| FR-USER-004 | The system shall allow an administrator to retrieve an authorized user representation. |
| FR-USER-005 | The system shall allow an administrator to change a permitted user's role through the protected role-management operation. |
| FR-USER-006 | The system shall allow an administrator to deactivate a permitted user through the protected deactivation operation. |

### 3.3 Role-Based Access Control

| Requirement ID | Requirement |
|---|---|
| FR-RBAC-001 | The system shall authorize protected operations from the authenticated server-side session rather than from client-provided role values. |
| FR-RBAC-002 | The system shall distinguish guest, customer, and administrator authorization contexts. |
| FR-RBAC-003 | The system shall restrict administrative catalog, inventory, user, and order-management operations to an active administrator. |
| FR-RBAC-004 | The system shall prevent a customer from reading or mutating another customer's protected data. |
| FR-RBAC-005 | The system shall return the defined authentication or authorization error contract when a protected operation is unauthenticated or unauthorized. |

### 3.4 Product Catalog

| Requirement ID | Requirement |
|---|---|
| FR-CAT-001 | The system shall display active categories and active products through the storefront. |
| FR-CAT-002 | The system shall provide product listing with supported pagination, search, category, price, and sorting parameters defined by the API contract. |
| FR-CAT-003 | The system shall provide an individual product representation for an eligible product identifier. |
| FR-CAT-004 | The system shall expose product availability and inventory information needed by the storefront and cart rules. |
| FR-CAT-005 | The system shall allow an administrator to create a category or product through validated protected operations. |
| FR-CAT-006 | The system shall allow an administrator to update permitted category and product fields using the expected version contract. |
| FR-CAT-007 | The system shall allow an administrator to archive or delete a category or product only when the applicable dependency and state rules permit it. |

### 3.5 Shopping Cart

| Requirement ID | Requirement |
|---|---|
| FR-CART-001 | The system shall provide a cart representation for an authorized customer or guest cart capability. |
| FR-CART-002 | The system shall allow an eligible actor to add an available product to the cart with a validated quantity. |
| FR-CART-003 | The system shall allow an eligible actor to change a cart-item quantity subject to quantity, availability, and version rules. |
| FR-CART-004 | The system shall allow an eligible actor to remove an item from the cart. |
| FR-CART-005 | The system shall allow an eligible actor to clear the cart. |
| FR-CART-006 | The system shall provide a cart summary containing authoritative item, subtotal, tax, total, availability, and version information required by checkout. |
| FR-CART-007 | The system shall persist customer and approved guest cart state in the database rather than relying solely on browser local storage. |
| FR-CART-008 | The system shall support the approved guest-to-account cart merge flow after customer registration or login. |
| FR-CART-009 | The system shall expose recoverable cart-merge conflicts and allow the approved conflict-resolution operations. |

### 3.6 Checkout

| Requirement ID | Requirement |
|---|---|
| FR-CHK-001 | The system shall accept a validated checkout request from an eligible customer or guest cart actor. |
| FR-CHK-002 | The system shall create an order from the authoritative cart contents and server-calculated monetary values. |
| FR-CHK-003 | The system shall support the approved checkout confirmation flow before order submission. |
| FR-CHK-004 | The system shall return a defined success or rejection result for the supported simulated payment outcomes. |
| FR-CHK-005 | The system shall prevent checkout when the actor, cart, product availability, quantity, price, or checkout token is invalid. |
| FR-CHK-006 | The system shall clear or transition the purchased cart according to the approved successful-checkout lifecycle. |

### 3.7 Orders

| Requirement ID | Requirement |
|---|---|
| FR-ORD-001 | The system shall persist an order and its order items after an accepted checkout. |
| FR-ORD-002 | The system shall provide an authorized order detail representation to the customer, administrator, or eligible guest order actor. |
| FR-ORD-003 | The system shall provide customer order history for the authenticated customer. |
| FR-ORD-004 | The system shall allow an administrator to list and inspect orders through protected operations. |
| FR-ORD-005 | The system shall allow an eligible customer to cancel an order through the supported cancellation operation. |
| FR-ORD-006 | The system shall allow an administrator to complete an eligible order through the supported completion operation. |
| FR-ORD-007 | The system shall restrict guest order reads to the approved guest order credential and order cookie contract. |

### 3.8 Payments

| Requirement ID | Requirement |
|---|---|
| FR-PAY-001 | The system shall persist payment state associated with an accepted order. |
| FR-PAY-002 | The system shall represent the supported simulated payment outcomes and expose the resulting order/payment state through the approved contract. |
| FR-PAY-003 | The system shall prevent a payment result from authorizing an order or actor outside the associated checkout context. |

### 3.9 Inventory

| Requirement ID | Requirement |
|---|---|
| FR-INV-001 | The system shall expose product inventory to authorized catalog and inventory consumers according to the visibility contract. |
| FR-INV-002 | The system shall allow an administrator to update product inventory using validated quantities and the expected version. |
| FR-INV-003 | The system shall reserve or decrement available stock as required by accepted checkout and return stock when an approved cancellation rule applies. |
| FR-INV-004 | The system shall reject cart and checkout operations that exceed available inventory. |

### 3.10 Administration

| Requirement ID | Requirement |
|---|---|
| FR-ADM-001 | The system shall provide an administrator dashboard with protected sections for overview, products, categories, inventory, users, and orders. |
| FR-ADM-002 | The system shall prevent protected administrative content from being mounted or exposed to an unauthenticated or unauthorized actor. |
| FR-ADM-003 | The system shall provide administrative pagination and filtering using server-returned totals and validated query parameters. |
| FR-ADM-004 | The system shall provide confirmation handling for destructive or state-changing administrative actions. |
| FR-ADM-005 | The system shall expose the REST API contract through the OpenAPI endpoint and the integrated API documentation page. |
| FR-ADM-006 | The system shall expose a health endpoint that reports the operational readiness state without exposing secret material. |

## 4. Business Rules

### 4.1 Authentication

| Requirement ID | Requirement |
|---|---|
| BR-AUTH-001 | Passwords shall be stored as password hashes and shall not be stored or returned as plaintext. |
| BR-AUTH-002 | Session and guest credentials shall be opaque, scoped to their approved purpose, validated server-side, and subject to their configured lifecycle. |

### 4.2 User Management

| Requirement ID | Requirement |
|---|---|
| BR-USER-001 | A deactivated user shall not be permitted to authenticate as an active user. |

### 4.3 Role-Based Access Control

| Requirement ID | Requirement |
|---|---|
| BR-RBAC-001 | Authorization recovery shall fail closed and shall not create a temporary identity, bypass, or client-side privilege elevation. |
| BR-RBAC-002 | The last active administrator cannot be deactivated or demoted when that would remove all active administrators. |

### 4.4 Product Catalog

| Requirement ID | Requirement |
|---|---|
| BR-CAT-001 | Public catalog reads shall not expose archived resources unless the approved administrative visibility contract authorizes the request. |
| BR-CAT-002 | Product prices shall be represented in non-negative USD minor units and shall be calculated by the server as the authoritative value. |

### 4.5 Shopping Cart

| Requirement ID | Requirement |
|---|---|
| BR-CART-001 | Cart mutations shall reject unavailable products, invalid quantities, stale versions, and requests that exceed the applicable inventory capacity. Persisted cart-item quantities shall be positive whole numbers not exceeding 100 and shall respect applicable availability and optimistic-version constraints. Updating an existing cart item to a quantity of zero shall remove the item from the cart. |
| BR-CART-002 | A guest cart credential shall authorize only the cart and operations associated with its validated guest identity and persisted cart. |

### 4.6 Checkout

| Requirement ID | Requirement |
|---|---|
| BR-CHK-001 | Checkout shall use a customer session when a valid customer session and guest credentials are both present, according to the approved credential precedence rules. |
| BR-CHK-002 | A checkout replay shall be authorized only for the original actor and shall return the approved idempotent result classification. |
| BR-CHK-003 | A checkout shall use a valid customer session or valid guest cart capability and shall not trust client-provided totals. |

### 4.7 Orders

| Requirement ID | Requirement |
|---|---|
| BR-ORD-001 | Order cancellation and completion shall be rejected when the current order state is not eligible for the requested transition; order transitions shall be explicit and state-dependent. |
| BR-ORD-002 | Order access shall be limited to the owning customer, an authorized administrator, or the validated guest capability defined for that order. |

### 4.8 Payments

| Requirement ID | Requirement |
|---|---|
| BR-PAY-001 | Payment processing in ShopHub is simulated application behavior; the system shall not represent it as settlement with an external payment provider. |

### 4.9 Inventory

| Requirement ID | Requirement |
|---|---|
| BR-INV-001 | Inventory quantities shall not become negative through an accepted application operation. |
| BR-INV-002 | Initial baseline inventory shall contain twelve products, with the approved out-of-stock products unavailable for purchase and the remaining stock defined by the baseline data. |

### 4.10 Security

| Requirement ID | Requirement |
|---|---|
| BR-SEC-001 | Mutation requests shall satisfy the configured same-origin and request-header security requirements, including the approved Origin/Referer and ShopHub request marker rules. |

### 4.11 Data Lifecycle

| Requirement ID | Requirement |
|---|---|
| BR-DATA-001 | Destructive lifecycle operations shall target only the validated configured instance and shall not silently adopt another instance. |
| BR-DATA-002 | Technical identities, password hashes, security-generation identifiers, and operational timestamps may differ between valid initializations while the functional baseline remains equivalent. |

## 5. Non-Functional Requirements

### 5.1 Security

| Requirement ID | Requirement |
|---|---|
| NFR-SEC-001 | The system shall validate configuration, instance identity, canonical paths, and security-generation identity before database lifecycle operations. |
| NFR-SEC-002 | The system shall fail closed when the master key, security-generation metadata, database identity, or active generation does not match. |
| NFR-SEC-003 | The system shall use Argon2id-compatible password hashing through the approved password service. |
| NFR-SEC-004 | The system shall apply cookie, CSRF, origin, request-body, query-parameter, and request-size controls defined by the HTTP security layer. |
| NFR-SEC-005 | The system shall avoid exposing credentials, hashes, master keys, sensitive environment values, or native internal errors in ordinary responses and lifecycle diagnostics. |
| NFR-SEC-006 | The system shall protect lifecycle and operational database actions with shared or exclusive operational locking as appropriate. |

### 5.2 Data Persistence and Integrity

| Requirement ID | Requirement |
|---|---|
| NFR-DATA-001 | The system shall persist supported users, products, inventory, carts, orders, payments, sessions, and technical metadata in SQLite. |
| NFR-DATA-002 | The system shall enforce the approved schema, migration history, foreign keys, indexes, constraints, and transaction boundaries. |
| NFR-DATA-003 | The system shall preserve valid persisted data across ordinary application restarts. |
| NFR-DATA-004 | The system shall perform readiness and integrity checks without silently repairing or overwriting an invalid database. |
| NFR-DATA-005 | The system shall use service-owned transactions and transaction-aware repositories for business operations requiring atomicity. |

### 5.3 Reliability

| Requirement ID | Requirement |
|---|---|
| NFR-REL-001 | The system shall use explicit lifecycle operations rather than implicit database mutation during application startup. |
| NFR-REL-002 | Lifecycle replacement shall stage and validate a candidate database before replacing the active database. |
| NFR-REL-003 | The system shall preserve prior database evidence through the approved quarantine/recovery mechanism after destructive replacement. |
| NFR-REL-004 | The runtime shall expose a health signal based on operational readiness and shall support bounded graceful shutdown in the Docker runtime. |
| NFR-REL-005 | The system shall provide request identifiers and structured application logging without including secret material. |

### 5.4 Usability

| Requirement ID | Requirement |
|---|---|
| NFR-USA-001 | The storefront shall provide understandable navigation between home, catalog, product detail, cart, checkout, confirmation, login, registration, and account areas. |
| NFR-USA-002 | The administration UI shall provide navigable sections for the administrative domains supported by the SUT. |
| NFR-USA-003 | Validation and authorization failures shall be represented through the application error and recovery patterns appropriate to the affected UI or API consumer. |
| NFR-USA-004 | The UI shall provide responsive layouts and visible interaction states for the supported application flows. |

### 5.5 Accessibility

| Requirement ID | Requirement |
|---|---|
| NFR-ACC-001 | Interactive UI controls shall be keyboard reachable and operable through their semantic controls or approved keyboard handlers. |
| NFR-ACC-002 | Form controls shall provide visible, associated labels and validation feedback. |
| NFR-ACC-003 | The UI shall provide visible focus indication for keyboard navigation. |
| NFR-ACC-004 | Accessibility behavior shall be maintained as an application requirement; this SRS does not claim WCAG certification or exhaustive accessibility conformance. |

## 6. Data Lifecycle Requirements

### 6.1 Database Initialization

| Requirement ID | Requirement |
|---|---|
| FR-DATA-001 | The system shall support explicit migration of a recognized new instance using the official migration artifacts. |
| FR-DATA-002 | The system shall initialize security metadata only after migration and before baseline seeding. |
| FR-DATA-003 | The system shall seed a deterministic functional baseline only when schema, identity, security, and empty-domain preconditions are satisfied. |
| FR-DATA-004 | The system shall verify readiness, schema compatibility, migration history, security generation, SQLite integrity, foreign keys, baseline compatibility, and active administrator state before reporting operational readiness. |

### 6.2 Clean Initialized State

| Requirement ID | Requirement |
|---|---|
| FR-DATA-005 | A clean initialized baseline shall contain one administrator, three categories, twelve products, and the approved initial inventory. |
| FR-DATA-006 | A clean initialized baseline shall contain zero customer users, zero carts, zero orders, zero payments, and zero sessions. |

### 6.3 Baseline Restoration

| Requirement ID | Requirement |
|---|---|
| FR-DATA-007 | The system shall provide `db:restore-baseline` to replace the active database with a newly migrated and seeded READY baseline. |
| FR-DATA-008 | Baseline restoration shall require an explicit destructive confirmation outside the approved isolated CI `--yes` context. |
| FR-DATA-009 | Baseline restoration shall validate the configured instance, active database/security pair, master key, seed credentials, and operational lock before replacement. |
| FR-DATA-010 | Baseline restoration shall preserve the previous database through the existing quarantine/recovery mechanism rather than silently discarding it. |
| FR-DATA-011 | Baseline restoration shall leave the replacement database in `READY` state with the approved administrator, catalog, and inventory baseline. |

### 6.4 Instance Isolation and Persistence

| Requirement ID | Requirement |
|---|---|
| NFR-DATA-006 | Each instance shall be identified by environment and instance ID and shall use a validated data directory. |
| NFR-DATA-007 | The system shall reject path traversal, unsafe namespaces, symbolic-link path components, repository intersections, and foreign instance identities. |
| NFR-DATA-008 | CI and Docker instances shall use isolated per-job or per-volume data locations and shall not depend on developer-local state. |
| NFR-DATA-009 | Stopping or recreating a Docker container without deleting its named volume shall preserve the instance data. |

## 7. System Constraints

| Constraint ID | Constraint |
|---|---|
| SC-001 | The application uses a local SQLite persistence model with Drizzle ORM and better-sqlite3; it does not require a separate database service. |
| SC-002 | The approved runtime baseline is Node.js 24.x with Next.js 16, React 19, TypeScript, and the locked project dependencies. |
| SC-003 | ShopHub supports explicit local lifecycle commands and a standalone Docker runtime; it does not perform implicit lifecycle actions at startup. |
| SC-004 | The application origin is configured explicitly and is part of the request-security contract. Hostname and port configuration must match the authorized instance. |
| SC-005 | The application uses a modular monolith and layered separation between presentation, Route Handlers, HTTP/security concerns, services, repositories, and persistence. |
| SC-006 | External QA projects must own their test framework, test data strategy, cleanup, reporting, and CI workflow unless an explicit managed-SUT contract authorizes otherwise. |
| SC-007 | The current system provides simulated payment behavior and does not integrate with a real payment processor. |
| SC-008 | The SRS does not define commercial availability, performance targets, regulatory compliance, WCAG certification, or production deployment guarantees. |
| SC-009 | The supported Docker image is a Linux runtime with a non-root application user and a persistent `/var/lib/shophub` data volume. |

