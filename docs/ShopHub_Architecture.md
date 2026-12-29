# ShopHub Architecture

## 1. Introduction

ShopHub is a full-stack ecommerce System Under Test (SUT) for professional QA and QA Automation training. It is designed to be functional, stable, reproducible, and controllable in local and CI environments.

ShopHub is not a test automation framework and is not a commercial production application. Independent QA Automation projects consume ShopHub as an external system through its user interface and REST API. Those projects are intentionally outside this repository and outside the ShopHub runtime architecture.

This document describes the architecture implemented in the repository: the system boundary, technology stack, application layers, persistence model, security boundaries, data lifecycle, runtime packaging, CI topology, and the architectural capabilities exposed to independent QA work. It is an architecture reference, not an API catalog, installation tutorial, Operations Guide, test plan, or historical development report.

The intended audience is a new Developer, QA Engineer, or QA Automation Engineer who needs to understand how ShopHub is built and how its components work together before reading the complete source code.

## 2. System Context

ShopHub is a single Next.js application with a browser-facing presentation layer, versioned REST endpoints, server-side business services, and an embedded SQLite database. Guests and signed-in users use the storefront and account pages. Administrators use the administration pages and administrator-protected API operations.

Independent QA Automation projects are consumers of the SUT. They may drive the UI, send HTTP requests to the REST API, inspect permitted responses, and manage test data through the approved operational procedures. They are not internal ShopHub modules and are not represented as part of the application layers.

```mermaid
flowchart LR
    Guest[Guest]
    Customer[Customer]
    Administrator[Administrator]
    QA[Independent QA Automation projects]

    subgraph SUT[ShopHub System Under Test]
        UI[Web UI<br/>storefront, account, administration]
        API[Versioned REST API<br/>/api/v1]
    end

    Guest -->|browser UI| UI
    Customer -->|browser UI| UI
    Administrator -->|browser UI| UI
    Guest -->|HTTP| API
    Customer -->|HTTP| API
    Administrator -->|HTTP| API
    QA -->|UI automation| UI
    QA -->|REST/HTTP consumers| API
```

**Diagram 1 — System Context Diagram.** The ShopHub boundary contains the UI and REST API only at this level. Independent QA projects are external consumers, even when they exercise the same scenarios as a human user.

## 3. Technology Stack

The versions below are taken from `package.json`, `package-lock.json`, the Dockerfile, and the current GitHub Actions workflow. A version is identified as a runtime version only where the repository configures or packages it as such.

| Technology | Version or resolution | Responsibility |
| --- | --- | --- |
| Node.js | `24.17.0` in Docker and CI; `24.x` in `package.json` engines | Server-side JavaScript runtime and operational script runtime |
| Next.js | `16.4.6` declared and resolved | App Router, server rendering, standalone production output, and Route Handlers |
| React / React DOM | `19.2.0` declared and resolved | Browser presentation and interactive UI components |
| TypeScript | `^5` declared; `5.9.3` resolved in `package-lock.json` | Application, server, and operational source language |
| REST API Route Handlers | Next.js Node.js runtime | HTTP entry points under `app/api/v1`, plus health and OpenAPI routes |
| Drizzle ORM | `0.45.4` declared and resolved | Typed relational access and schema-to-migration tooling integration |
| better-sqlite3 | `13.1.1` declared and resolved | Synchronous native SQLite driver for Node.js |
| SQLite | Embedded database; `3.54.1` recorded as the observed native runtime in the approved baseline | Persistent relational storage, constraints, WAL mode, and transactions |
| Argon2id | `argon2` `0.45.2` | Password hashing and verification |
| Docker | Multi-stage Dockerfile based on `node:24.17.0-slim` | Reproducible standalone runtime packaging |
| GitHub Actions | Workflow in `.github/workflows/ci.yml` | Quality/build, lifecycle smoke, and container validation jobs |

The package lock is the source for resolved npm package versions. The Dockerfile and CI workflow independently pin the Node.js runtime to `24.17.0`. The application uses the Node.js runtime rather than the Edge runtime for its Route Handlers and database access.

## 4. Architectural Overview

ShopHub is a modular monolith: one Next.js application contains multiple business modules, one HTTP surface, and one embedded database. Modules are separated by responsibility, but they are deployed and operated together. There are no microservices, external database servers, or mandatory external runtime dependencies.

The architecture is layered around a clear direction of dependency:

1. Presentation code renders pages and calls the API client.
2. Route Handlers process HTTP requests and responses.
3. HTTP and security code validates transport, request shape, origin/CSRF controls, and actor access.
4. Application services apply business rules and own transaction boundaries.
5. Repositories perform data access through an explicit read or transaction context.
6. Drizzle maps the application queries to `better-sqlite3`.
7. SQLite provides the durable relational store and database-level integrity checks.

Route Handlers are not a mandatory sequential layer between every component. They are HTTP entry points. Security checks and actor resolution are invoked by the handlers or the relevant actor/service boundary; the service layer remains the owner of business orchestration and write transactions.

```mermaid
flowchart TD
    P[Presentation Layer<br/>Next.js pages, React components, contexts]
    R[REST API Route Handlers<br/>app/api/v1 and operational routes]
    H[HTTP and Security mechanisms<br/>request context, validation, origin/CSRF,<br/>cookies, authentication and authorization]
    S[Application Services<br/>catalog, cart, identity, inventory, orders, users]
    Repo[Repositories<br/>transaction-aware data access]
    ORM[Drizzle ORM]
    Driver[better-sqlite3]
    DB[(SQLite database)]

    P -->|REST client / browser navigation| R
    R --> H
    R --> S
    H -->|resolved actor and request constraints| S
    S -->|business orchestration| Repo
    S -->|service-owned transaction context| Repo
    Repo --> ORM
    ORM --> Driver
    Driver --> DB
```

**Diagram 2 — High-Level Architecture.** The diagram shows the central request and persistence path. HTTP/security code constrains access at the boundary, while services decide business outcomes and own transaction orchestration. Repositories do not start independent write transactions.

## 5. Repository Structure

The following tree is a simplified view of the current repository. It includes real paths and focuses on architectural responsibilities rather than listing every file.

```text
app/
  api/
    health/                 Health Route Handler
    openapi/                OpenAPI delivery Route Handler
    v1/                     Versioned REST Route Handlers
  account/                  Customer account pages
  admin/                    Administrator pages and UI shell
  products/                 Storefront catalog pages
  cart/                     Cart page
  checkout/                 Checkout page
  confirmation/             Order confirmation page
  login/                    Login page
  register/                 Registration page
components/                 Reusable presentation components
context/                    React authentication and cart contexts
lib/
  api-client/               Browser REST client and API error mapping
  catalog/                  Presentation-facing catalog helpers
database/
  migrations/               Official Drizzle SQLite migrations
docs/
  openapi/                  OpenAPI contract artifact
server/
  config/                   Runtime and environment configuration
  database/                 Connection, ORM, readiness, schema, and repository contexts
    schema/                 Drizzle definitions for domain and system-state tables
  http/                     Request processing, validation, responses, and authorization
  logging/                  Structured application event logging
  modules/                  Catalog, cart, identity, inventory, orders, and users
  operations/               Locks, maintenance, replacement, recovery, backup, cleanup
  paths/                    Instance and operational directory resolution/validation
  security/                 Passwords, cookies, credentials, cryptography, and policies
  services/                 Service transaction foundation and persistence errors
scripts/
  config/                   Environment loading for application and CLI processes
  database/                 Explicit migration, initialization, seed, verify, reset, and recovery commands
  runtime/                  Runtime preload and graceful-shutdown support
  build-operational.mjs    Compiles operational TypeScript into the runtime bundle
  assemble-runtime.mjs     Completes the standalone runtime contents
Dockerfile                  Multi-stage standalone container definition
.github/workflows/ci.yml    GitHub Actions quality/build and runtime validation workflow
```

The source tree reflects the current implementation. In particular, the approved historical baseline used conceptual names such as `server/db` and `server/auth`; the implemented paths are `server/database`, `server/security`, and `server/http`.

## 6. Application Layers & Responsibilities

### Presentation

The presentation layer is implemented by Next.js pages under `app/`, reusable components under `components/`, and browser contexts under `context/`. It presents catalog, cart, checkout, account, and administration experiences. The browser consumes ShopHub through HTTP and the API client under `lib/api-client`; it does not access SQLite, Drizzle, or server repositories directly.

### REST API and HTTP processing

Route Handlers under `app/api/v1/` are the versioned HTTP entry points. They establish a request context and request ID, apply request security, parse JSON or query/path input, resolve the applicable actor, call an application service, and convert success or failure into the HTTP response contract. `server/http/validation.ts` performs strict type and field checks and returns structured validation errors. `server/http/responses.ts` maps application outcomes to JSON responses and Problem Details-style errors.

The request security boundary checks the configured host and application origin. Mutating requests require origin/referrer agreement and the `X-ShopHub-Request: 1` request-security header; cross-site and same-site fetch contexts are rejected. Body rules are enforced for bodyless operations. Route Handlers use the Node.js runtime because the application relies on synchronous native SQLite access.

### Security and authorization

Cookies are parsed and serialized by `server/security/cookies.ts`. Session resolution is performed by the identity module and uses server-side session records. `server/http/authorization.ts` distinguishes optional, authenticated, and administrator actors. Guest cart and guest-order access use separate opaque credentials and hashed capabilities; they are not treated as authenticated user sessions.

Authorization is operation-specific. Public catalog reads can be accessed without a user session, cart operations require a valid account or guest cart actor, customer operations require an authenticated session, and administrator operations additionally require the `ADMIN` role. Invalid or expired credentials are rejected without exposing sensitive details.

### Application services

The service modules own business rules and orchestration:

| Module | Main responsibility |
| --- | --- |
| `server/modules/catalog` | Product and category validation, reads, creation, updates, and archive behavior |
| `server/modules/cart` | Cart actor resolution, cart reads, item changes, clear behavior, version conflicts, and guest/account cart merge |
| `server/modules/identity` | Registration, login/logout support, session resolution, and administrator entry behavior |
| `server/modules/inventory` | Administrator inventory reads and stock updates |
| `server/modules/orders` | Checkout, order creation, order reads, completion, cancellation, and payment simulation orchestration |
| `server/modules/users` | User administration and user lifecycle operations |

Services use `server/services/service-transaction.ts` and the repository transaction foundation. Write operations use immediate transactions where appropriate, and safe retry policies handle retryable SQLite contention outside the transaction. Business decisions, conditional writes, and response DTO creation stay above the repository layer.

### Repositories and transaction boundaries

Repositories are implemented in the module directories, for example `product.repository.ts`, `category.repository.ts`, `cart.repository.ts`, `session.repository.ts`, `user.repository.ts`, and `order.repository.ts`. They expose focused reads and writes for their aggregate or data concern.

`server/database/repository-context.ts` supplies explicit read and transaction contexts. Repository reads can use the read executor; repository writes require a transaction context. This prevents a repository from silently opening an unrelated write transaction and allows multiple repository calls to participate in the service-owned transaction. Conditional writes compare expected versions and return an applied, unchanged, or not-applied outcome where the business operation needs optimistic concurrency behavior.

### Persistence

`server/database/connection.ts` manages `better-sqlite3` connections, enables foreign keys, configures WAL mode and the busy timeout, validates database paths, and reuses connections per database path. `server/database/orm.ts` creates the Drizzle database facade. The database schema is declared under `server/database/schema/` and official migration artifacts are stored under `database/migrations/`.

## 7. Request Processing Flow

Adding a product to a cart demonstrates the normal path from HTTP boundary to a transactional persistence change. The same service can be reached by the browser UI through the API client or by an independent API consumer.

```mermaid
sequenceDiagram
    participant UI as UI or QA HTTP client
    participant API as POST /api/v1/cart/items
    participant Sec as HTTP/security controls
    participant Svc as cart.service.addCartItem
    participant Repo as cart/product repositories
    participant SQLite as Drizzle + better-sqlite3
    participant DB as SQLite

    UI->>API: POST JSON with productId, quantity, expectedVersion
    API->>Sec: assert request security and parse/validate body
    Sec-->>API: allowed request or 403/422 failure
    API->>Svc: resolveCartActor(request)
    Svc->>SQLite: read session or guest capability and cart context
    SQLite->>DB: SELECT actor/cart state
    DB-->>SQLite: actor/cart result
    API->>Svc: addCartItem(actor, validated input)
    Svc->>SQLite: begin immediate service-owned transaction
    Svc->>Repo: authorize actor; check cart version; load product/category/cart lines
    Repo->>SQLite: transaction-scoped reads
    SQLite->>DB: SELECT cart, product, category, cart_items
    DB-->>SQLite: current state
    Svc->>Svc: reject archived item, excessive quantity, or insufficient stock
    Svc->>Repo: create cart if needed and apply versioned item change
    Repo->>SQLite: conditional cart update and cart-item insert/update
    SQLite->>DB: write cart and cart_items
    DB-->>SQLite: persisted rows
    Svc->>SQLite: return successful transaction callback result
    SQLite-->>Svc: transaction completes, commits, and returns updated cart
    Svc-->>API: cart DTO
    API-->>UI: JSON cart response with request ID
```

**Diagram 3 — Request Processing Sequence.** Security and validation happen before the service operation. The service owns the immediate transaction; the repository receives the transaction context and performs conditional persistence. The transaction helper commits only after the callback returns successfully. If validation or persistence raises an error, the transaction callback fails and the driver rolls back the transaction; the API returns an error rather than a partial cart write.

The guest bootstrap path is a related special case. When the cart endpoint receives a valid secure bootstrap request without an existing cart credential, `secureBootstrapCart` issues the guest credentials, persists an empty guest cart, and only then returns the cookies and cart representation. The empty cart is therefore durable before the corresponding credential is emitted.

## 8. Database Architecture

ShopHub uses an embedded SQLite database stored in the configured instance data directory. `better-sqlite3` provides synchronous native access and Drizzle provides the typed query and schema integration. Connections enable foreign-key enforcement and WAL mode and use a configured busy timeout. Database readiness checks inspect migration history, schema compatibility, system state, security generation, baseline readiness, and the presence of an active administrator.

The nine functional domain entities are `categories`, `products`, `users`, `sessions`, `carts`, `cart_items`, `orders`, `order_items`, and `payments`. `_shophub_system_state` is a technical singleton for database identity, security-generation metadata, baseline version, and initialization status; it is not a functional domain entity. The migration journal is also lifecycle metadata rather than a domain entity.

```mermaid
erDiagram
    categories ||--o{ products : contains
    users ||--o{ sessions : owns
    users |o--o| carts : has
    carts ||--o{ cart_items : contains
    products ||--o{ cart_items : appears_in
    users |o--o{ orders : places
    orders ||--o{ order_items : contains
    products ||--o{ order_items : referenced_by
    orders ||--|| payments : has

    categories {
        string id PK
        string name
        string name_key UK
        timestamp archived_at
    }
    products {
        string id PK
        string category_id FK
        integer price_minor
        integer stock_quantity
        integer version
        timestamp archived_at
    }
    users {
        string id PK
        string email_normalized UK
        string role
        string password_hash
        timestamp deactivated_at
    }
    sessions {
        string id PK
        string user_id FK
        string token_hash UK
        timestamp expires_at
        timestamp revoked_at
    }
    carts {
        string id PK
        string user_id FK
        string guest_token_hash UK
        integer version
        timestamp guest_expires_at
    }
    cart_items {
        string cart_id PK,FK
        string product_id PK,FK
        integer quantity
    }
    orders {
        string id PK
        string user_id FK
        string order_number UK
        string checkout_key UK
        string status
        integer total_minor
    }
    order_items {
        string order_id PK,FK
        string product_id PK,FK
        integer quantity
        integer unit_price_minor
    }
    payments {
        string order_id PK,FK
        string simulation_reference UK
        string result
        integer amount_minor
    }
```

**Diagram 4 — Database Entity Relationship Diagram.** The ERD shows the principal functional relationships and representative keys. The nullable `user_id` in both `carts` and `orders` makes the association with `users` optional: a cart or order may belong to a customer, or may be guest-owned. The unique user-cart constraint allows at most one cart per user, while guest carts use their own unique guest capability hash. `cart_items` and `order_items` use composite primary keys. `payments` are one-to-one with orders. Foreign keys are enforced; the schema uses restrictive deletes except for cart-item rows cascading from their cart.

Important integrity mechanisms include:

- Primary keys, unique keys, foreign keys, and SQLite `CHECK` constraints enforce identifiers, ownership alternatives, roles, statuses, ranges, timestamps, and payment consistency.
- Product and cart quantities are bounded. Cart versions support conditional writes and conflict detection.
- Orders retain checkout snapshots and immutable monetary values; payment is simulated and stores no PAN or CVV.
- `totalItems` and `totalPages` are calculated pagination metadata. The current implementation does not use the historical `totalResults` name.
- Removing the last item, or clearing a cart, removes cart-item rows but preserves the cart row and increments its version when the content changes. An empty cart is therefore a valid persisted state.

## 9. Authentication & Authorization

Authentication answers “who is presenting this request?” Authorization answers “may that actor perform this operation?” ShopHub keeps those concerns distinct.

User passwords are hashed and verified with Argon2id through `server/security/password.ts`. A successful account login creates or resolves a server-side session represented by a `sessions` row and a secure session cookie. The session cookie is a capability for resolving the server-side session; the browser does not receive a password hash or direct database access.

Guest access is separate. Guest identity and guest cart credentials are opaque values whose hashes are stored or compared server-side. Guest cart bootstrap persists an empty cart before returning the cart credential. A guest credential is not an authenticated user session and is never presented as equivalent to customer authentication.

Customer access requires a valid, unexpired, non-revoked session for a non-deactivated user with role `CUSTOMER`. Administrator access first requires a valid session and then requires role `ADMIN`. Public catalog reads may be available without a session; cart, account, order, and administrative operations apply their own operation-specific access rules. Guest order access uses a protected guest-order capability and expiry rather than an account session.

```mermaid
flowchart TD
    Request[HTTP request]
    Transport[Host, transport, Origin/Referer checks]
    CSRF[Mutation request-security header and fetch-site checks]
    Requirement{Endpoint's declared access requirement}
    Public[Public operation]
    Optional[Optional authentication<br/>continue with anonymous or valid actor]
    Guest[Guest credential required]
    Session[Authenticated session required]
    Admin[Authenticated session + ADMIN role]
    Credential{Credential valid?}
    Scope{Role, ownership, or capability scope valid?}
    Authorized[Authorized operation]
    Reject401[401 authentication required or invalid credential]
    Reject403[403 security, role, or resource-scope rejection]

    Request --> Transport
    Transport -->|mutation| CSRF
    Transport -->|read| Requirement
    CSRF -->|allowed| Requirement
    CSRF -->|failed| Reject403
    Transport -->|failed| Reject403
    Requirement --> Public
    Requirement --> Optional
    Requirement --> Guest
    Requirement --> Session
    Requirement --> Admin
    Optional -->|no credential| Authorized
    Optional -->|credential supplied| Credential
    Guest --> Credential
    Session --> Credential
    Admin --> Credential
    Credential -->|missing, malformed, expired, revoked| Reject401
    Credential -->|valid| Scope
    Scope -->|valid role, ownership, or capability| Authorized
    Scope -->|invalid role, ownership, or capability| Reject403
```

**Diagram 5 — Authentication & Authorization Flow.** The endpoint's declared access requirement is evaluated after applicable HTTP and security checks; the absence of a credential does not make a protected operation public. Public operations, optional authentication, guest capabilities, authenticated sessions, and administrator access follow different conceptual branches. Valid credentials must still pass role, ownership, or capability-scope checks.

Credential precedence is operation-specific rather than a global fallback. For cart resolution, a valid account session takes the account-cart path; otherwise the guest credential and cart credential must resolve to a valid guest cart. A malformed or invalid cookie does not become an anonymous authenticated user. The implementation rejects ambiguous origin/security headers and does not expose secret values in application errors or logs.

## 10. Data Lifecycle & Reproducibility

ShopHub uses explicit lifecycle commands and readiness metadata to make a known state reproducible. The normal application startup path does not automatically run migration, security initialization, baseline seeding, reset, or restoration. The runtime preload acquires operational protection and performs readiness checks; it exits when the configured database is not ready.

The lifecycle is deliberately explicit:

```mermaid
flowchart TD
    Start[New or existing instance]
    Migrate[Explicit database migration]
    Security[Explicit security initialization]
    Seed[Explicit baseline seeding]
    Verify[Explicit database verification]
    Ready[(READY state)]
    Use[Application usage]
    Restore[Explicit baseline restoration or reset]
    Replace[Controlled database replacement]
    Quarantine[Quarantine previous data and security generation]
    Recover[Explicit recovery using preserved operational evidence]
    Recheck[Verify final database/security pair]

    Start --> Migrate --> Security --> Seed --> Verify --> Ready
    Ready --> Use
    Use --> Restore
    Restore --> Replace
    Replace --> Quarantine
    Quarantine --> Recheck
    Recheck --> Ready
    Quarantine --> Recover
    Recover --> Recheck
```

**Diagram 6 — Data Lifecycle.** Initialization and restoration are separate, explicit operations. Replacement retains operational evidence and can quarantine the previous data/security generation; recovery is an explicit path back to a checked state.

The `REQUIRED`/`READY` system-state metadata, baseline version, security generation, migration history, database identity, and integrity checks distinguish a verified functional state from an empty directory. Restoring a clean baseline does not mean deleting every historical artifact: operational locks, quarantine records, backups, and recovery evidence may be retained by design.

The full commands, confirmations, isolation requirements, and recovery procedures belong in the [ShopHub Operations Guide](ShopHub_Operations_Guide.md), not in this architecture reference.

## 11. Runtime, Deployment & CI

### Local runtime

The local application runs as a Node.js Next.js application. Development uses the Webpack dev command and the runtime preload; production uses the standalone Next.js server. `next.config.ts` sets `output: "standalone"`, and the package scripts use Webpack for development and build operations. The runtime preload loads configuration, acquires the shared operational lock, checks database readiness, and installs graceful shutdown handling.

### Docker runtime

The Dockerfile is a multi-stage build based on Debian slim. It installs native build tools only in the dependency/build stages, builds the standalone Next.js output and operational bundle, prunes development dependencies, and copies only the runtime artifacts into the final image. The final process runs as non-root user/group UID/GID `10001`, exposes port `3000`, and uses `/var/lib/shophub` as the persistent data directory. Node is launched as the container process, so it is PID 1. No Docker Compose file or published image registry is required by the repository.

The database is not initialized by the image entrypoint. A caller or CI job must execute the explicit lifecycle commands against the mounted data directory before the application can become ready.

### Operational endpoint and shutdown

`GET /api/health` is a no-store HTTP readiness endpoint. It returns `UP` only when the database readiness checks pass, `NOT_READY` while the process is draining or initialization is incomplete, and `DOWN` when the database cannot be accessed. SIGTERM/SIGINT changes the runtime to a draining state and allows a bounded graceful-shutdown window before forced termination.

```mermaid
flowchart TD
    Local[Local execution<br/>Next.js Node runtime]
    LocalDB[(Configured local SQLite instance)]
    Local -->|runtime preload and readiness| LocalDB

    Docker[Standalone Docker runtime<br/>Debian slim, UID/GID 10001]
    Volume[(Docker persistent volume<br/>/var/lib/shophub)]
    Docker -->|SHOPHUB_DATA_DIR| Volume

    CI[GitHub Actions]
    Quality[Quality & Build]
    Smoke[SUT Lifecycle Smoke]
    Container[Container Validation]
    CI --> Quality
    Quality -->|needs successful build| Smoke
    Quality -->|needs successful build| Container
    Smoke -->|explicit lifecycle + HTTP smoke| Isolated[Isolated CI instance]
    Container -->|explicit lifecycle + health/container checks| DockerCI[Validated CI container]

```

**Diagram 7 — Runtime & Infrastructure.** Local execution and Docker both use an explicitly configured SQLite instance. CI first performs quality/build work, then runs independent lifecycle smoke and container validation jobs that create isolated data. The workflow does not publish an image or deploy ShopHub externally.

The current workflow dependencies are explicit: `sut-lifecycle-smoke` and `container-validation` both require `quality-build`. Quality/build installs dependencies, runs the non-blocking lint policy, reviews dependency risk, validates TypeScript, and builds the production runtime. The smoke job runs migration, security initialization, seed, verification, standalone startup, health checks, product HTTP checks, and storefront HTTP checks. Container validation builds the image, mounts a volume at `/var/lib/shophub`, runs the same explicit lifecycle stages, and validates the running container and health endpoint.

The runtime and CI details above are statically confirmed from the Dockerfile, package scripts, runtime preload, and workflow. This documentation activity did not execute a build, start a container, or perform runtime validation.

## 12. Architecture for Independent QA

ShopHub exposes several independently testable surfaces without embedding an automation framework in the SUT repository.

| QA area | Architectural capability |
| --- | --- |
| UI testing | Stable Next.js pages, reusable components, user-facing flows, and test-oriented UI structure |
| API testing | Versioned REST Route Handlers, JSON contracts, HTTP status/error behavior, request IDs, and OpenAPI artifact |
| Database testing | Persistent SQLite schema, foreign keys, constraints, migrations, readiness checks, and explicit verification |
| Security testing | Argon2id passwords, server-side sessions, role checks, guest capabilities, origin/CSRF controls, and safe error boundaries |
| Data management | Explicit migration, security initialization, deterministic baseline seed, backup/restore, reset, quarantine, and recovery mechanisms |
| Integration testing | Real UI-to-API-to-service-to-repository-to-SQLite path in one controllable SUT |
| Environment validation | Health endpoint, operational locks, readiness state, standalone runtime, Docker volume, and CI smoke/container checks |

Independent QA Automation projects can consume the SUT through the browser UI or HTTP REST API. They can use approved lifecycle procedures to obtain a known environment and use API responses and UI behavior as test oracles. They do not become ShopHub modules, and this document does not prescribe a test framework or automation architecture.

Direct external access to the SQLite file is not presented as a validated integration contract. Database-oriented QA should use the approved environment and data-management procedures and should treat direct file access as an external operational concern requiring its own validation.

## 13. Related Documentation

- [Repository README](../README.md) — repository-level orientation and developer-facing overview.
- [ShopHub SRS](ShopHub_SRS.md) — functional and non-functional requirements.
- [ShopHub User Guide](ShopHub_User_Guide.md) — user-facing behavior for guests, customers, and administrators.
- [ShopHub Operations Guide](ShopHub_Operations_Guide.md) — operational procedures for initialization, runtime, backup, restoration, and recovery.
- [ShopHub Known Limitations](ShopHub_Known_Limitations.md) — record of accepted limitations and validation boundaries.
- [OpenAPI contract](openapi/openapi.json) — REST contract artifact.

