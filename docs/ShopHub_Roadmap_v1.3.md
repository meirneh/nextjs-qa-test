# ShopHub — Full-Stack QA Playground
## Project Roadmap
Version 1.3 | 2026-11-20 | Phase 04 IN PROGRESS — Parts 1–3 closed

### Mission
Extend the existing ecommerce application into a stable, reproducible, locally controlled full-stack system under test (SUT). Preserve existing functionality and enable manual, UI, REST API, database, integration, E2E, security, accessibility, performance and CI/CD testing. Future automation frameworks are separate projects, not the current development objective.

Repository: https://github.com/meirneh/nextjs-qa-test

### Roadmap

| Phase | Name | Status | Deliverable / exit criterion |
|---|---|---|---|
| 01 | Planning | CLOSED | Mission, scope and workflow established. |
| 02 | Repository Audit | CLOSED | Read-only inventory, technical gaps and existing test limitations reviewed. |
| 03 | Architecture Design | CLOSED | Approved functional scope, data model, API contracts, security, environment and validation strategy. |
| 04 | Database Implementation | IN PROGRESS | Compatible persistence stack, schema, repositories, migrations, Argon2id ADMIN seed, master key, security generation, readiness metadata and controlled database lifecycle validated. |
| 05 | REST API Implementation | PENDING | Business services, 44 REST operations, validation, error contracts, OpenAPI/Swagger, health and logging; protected capabilities remain fail-closed until Phase 07. |
| 06 | Frontend Integration | PENDING | Existing ecommerce flows and ten administrative pages progressively integrated with REST and persistent data; protected capabilities remain fail-closed. |
| 07 | Authentication & Authorization | PENDING | Registration, login, logout, persistent sessions, RBAC, cookies, CSRF, guest credentials and rate limiting validated. |
| 08 | Validation & Stabilization | PENDING | Local functional and integration checks, regression, persistence, recovery, fault injection, build and external QA contract validated. |
| 09 | Docker & CI/CD Readiness | PENDING | Containerized SUT and isolated automated startup, initialization, validation and teardown in GitHub Actions. |
| 10 | Documentation | PENDING | SRS, adapted STD, setup, architecture, API, data lifecycle, local/Docker/CI usage and known limitations documented. |

### Scope and requirements
- Preserve catalog, search, filters, sorting, product details, cart and checkout; replace simulated order persistence with real backend behavior. Payments remain simulated.
- Persistent products, inventory, users and orders; controlled data lifecycle, CRUD, seed, reset and cleanup. Server restart must not erase local persisted data.
- Registration, login, logout, user management, authentication and authorization. Basic administrative dashboard and product, category, inventory, user and order management. Customer order history, persistent guest and authenticated carts, customer cancellation of eligible orders and role-based access follow the approved Phase 03 baseline.
- REST API contracts, consistent errors, server-side validation, authoritative business calculations, OpenAPI/Swagger, logging and health check.
- Local development without mandatory Docker; portable configuration, Windows/Linux compatibility, configurable database path and port. Docker and GitHub Actions readiness are approved scope; implementation planned for Phase 09, with earlier compatibility checks as needed.
- CI uses isolated test data and an independently started SUT; no dependency on the developer computer or public hosting. Local persistent data must not be affected by CI runs.
- Future frameworks own their test setup, independence, cleanup, reporting and CI workflows. ShopHub supplies the controlled test environment.

### Phase 02 baseline and limitations
- Static audit reported Next.js 16.0.5, React 19.2.0, TypeScript 5.9.3 and Playwright 1.57.0. Existing frontend routes cover home, catalog, product details, cart, checkout and confirmation.
- Catalog contains 12 static products; cart uses localStorage; checkout and confirmation are simulated. No business REST API, database, persistent orders or user authentication exists.
- Existing automation: 13 test definitions versus 41 documented cases. This is a count comparison, not verified coverage or a pass rate. Some assertions and test infrastructure have weaknesses. No tests, build or application execution performed during the audit; runtime baseline remains unverified.
- Repository unchanged during audit. Existing tests remain untouched for now; targeted regression use will be evaluated. Detailed traceability and completion of legacy tests are deferred. test_cases_guide.txt stays outside the repository and is not supplied to Codex now.
- Historical QA_TEST_INSTRUCTIONS.md restricts application changes for the original assignment; AD-001 confirms that the restriction applies only to the original assignment; preserve the file unchanged. Node.js README compatibility and other documentation discrepancies require review.

### Phase 03 approved architecture baseline
- All seven Parts closed — PASS. AD-001 through AD-073 approved; nine persistent domain entities, 44 REST operations, ten administrative pages, zero architectural blockers and zero required corrections.
- Next.js 16, React 19, TypeScript, Node 24 LTS, versioned Next.js Route Handlers, modular monolith and layered architecture; SQLite, Drizzle ORM and better-sqlite3. Argon2id password hashing; exact compatible dependency versions require Phase 04 validation.
- Domain entities: Category, Product, User, Session, Cart, CartItem, Order, OrderItem and Payment. Technical metadata and migration journal are separate. Service-owned transactions, transaction-aware repositories, explicit concurrency versions, inventory return capacity, USD minor units and idempotent checkout.
- Persistent opaque sessions, centralized RBAC, purpose-separated guest credentials, same-origin CSRF, generation-bound credentials and stable historical checkout subject hashing. Protected capabilities remain fail-closed until implemented.
- Explicit migrate → security:init → seed → verify → start sequence; no implicit lifecycle operations at startup. Deterministic baseline: three categories, twelve original products (4 and 9 out of stock), one ADMIN with externally supplied password. Isolated instance bundles, master-key identity, safe reset/restore, cleanup and backup protocols.
- Docker design: Debian-based Node 24 standalone image, non-root runtime, instance-scoped volume, one-off lifecycle commands. CI uses ephemeral per-job instances. Independent QA repositories distinguish External SUT from Managed SUT and pin the SUT source revision. No public hosting, registry or deployment pipeline required initially.
- Accepted limitations include SQLite single-writer behavior, downtime for destructive lifecycle operations, native dependency and standalone tracing validation, guest credential invalidation on restore, and inability to detect coherent rollback of the entire operational bundle without external monotonic state.
- Detailed approved decisions, logical schema, API contracts, security policies and lifecycle protocols must be preserved in the Architecture Baseline reference. This roadmap is a progress and scope summary, not a replacement for those specifications.
- Phase 03 was read-only; no implementation or runtime validation was performed. Technical validations remain assigned to Phases 04–09.

### Phase 04 — Database Implementation progress

| Part | Name | Status |
|---|---|---|
| 1 | Persistence Platform Compatibility | CLOSED — PASS |
| 2 | Database Foundation | CLOSED — PASS |
| 3 | Database Schema & Migrations | CLOSED — PASS |
| 4 | Repository Layer | NEXT |
| 5 | Database Security Foundation | PENDING |
| 6 | Deterministic Baseline & Readiness | PENDING |
| 7 | Database Lifecycle Management | PENDING |
| 8 | Final Database Validation & Approval | PENDING |

Part 1 closed on 2026-11-13:

| Activity | Result |
|---|---|
| Step 1 — Compatibility Spike | CLOSED — 34 PASS, CV31 risk accepted, CV36 deferred |
| Environment Readiness | PASS |
| Next.js Security Review & Remediation | CLOSED — conditional residual risk acceptance |
| Step 2 — Dependency Selection & Installation | CLOSED — PASS; incremental diff approved |
| Step 3 — Persistence Platform Validation | CLOSED — 12/12 PASS |
| Architecture Baseline | v1.1 |

- Node.js 24.17.0, npm 11.13.0, Next.js and eslint-config-next 16.4.6, SQLite 3.54.1, drizzle-orm 0.45.4, better-sqlite3 13.1.1, argon2 0.45.2, drizzle-kit 0.31.11, @types/better-sqlite3 9.6.0 and @types/node 24.19.2 validated locally on Windows x64. Existing React, TypeScript and Playwright versions preserved. jose installation deferred until needed.
- Native runtime, SQLite and Drizzle operations, Argon2id, TypeScript, production build, limited application smoke and repository integrity passed during Part 1. Persistent database foundation and schema/migrations were subsequently implemented and validated in Parts 2–3; repositories and later lifecycle capabilities remain pending.
- Security risks are conditionally accepted, not resolved. Linux/Docker validation remains deferred to Phase 09; legacy lint and regression observations remain open. See Architecture Baseline v1.1, section 13, for evidence, conditions and deferred work.
Part 2 — Database Foundation: CLOSED — PASS. Environment configuration, database connection/foundation and supporting integration were implemented and validated. Foundation regression: 8/8 PASS; typed ORM integration: 7/7 PASS; native schema validation: 9/9 PASS (validation evidence from Part 3 integration). No repository-layer implementation is implied by this closure.

Part 3 — Database Schema & Migrations: CLOSED — PASS. Steps 1–5 completed: schema design, TypeScript schema implementation, ORM integration, migration generation/static audit, and migration execution/validation.

| Part 3 validation | Result |
|---|---|
| Migration readiness (CP1) | 14/14 PASS |
| Clean migration and repeatability/persistence (CP2/CP4; Harness 1) | 15/15 PASS |
| Runtime schema validation (CP3; Harness 2) | 25/25 PASS; 295 scenarios started, 0 failed/blocked |
| Migration atomicity (CP5; Harness 3) | 3/3 PASS |
| Final validation and acceptance (CP6) | PASS; TypeScript and ESLint PASS |

- Official migration artifacts: `database/migrations/0000_initial_schema.sql`, `database/migrations/meta/0000_snapshot.json`, and `database/migrations/meta/_journal.json`. Their SHA-256 hashes were verified unchanged throughout the validation harnesses. Temporary harnesses and outputs were removed.
- Physical schema: 10 application/technical tables, 100 columns, 11 foreign keys, 14 indexes, 124 CHECK constraints and 5 defaults; the Drizzle migration journal is managed separately. No baseline seed or security initialization was performed in Part 3.
- Accepted observations: migration SQL creation order is not topological but executed successfully; some TypeScript constraint names are not emitted literally in SQLite SQL, while the physical constraints were validated. SQLite RESTRICT failures may report `SQLITE_CONSTRAINT_TRIGGER` with the foreign-key error message. No Part 3 blockers remain.
- Identity/schema/history verification, security initialization, deterministic seed, readiness, backup/recovery and complete database lifecycle are assigned to later Phase 04 parts. Do not treat Part 3 migration execution tests as completion of these future controls.
- Phase 04 remains IN PROGRESS; Parts 1–3 closure does not satisfy the phase exit criterion. All AD-001–AD-073 and later phase scopes remain unchanged. Architecture Baseline v1.1 remains the approved architectural reference; its historical progress notes are retained as a point-in-time record.

### Working agreement
ChatGPT acts as architect and reviewer; Codex implements approved work in the local repository; the user validates locally. Proceed one step at a time: analyze, propose, approve, implement, validate. No unapproved changes, speculative refactoring, dependencies or test execution by Codex. Request complete diffs for all modified files. Communication and Codex prompts in Spanish; repository code, names, comments and documentation in English. Use one numbered ChatGPT and Codex session per phase where practical. Close each phase with an updated roadmap and a self-contained continuity prompt.

### Next action
After completing the documentation review, review `git status` and `git diff`, approve a coherent commit for Phase 04 Parts 1–3, and push it to GitHub. Close the current session with a self-contained continuity prompt. In the next session, begin Phase 04 Part 4 — Repository Layer, Step 1: audit the existing persistence/schema implementation against the approved repository contracts in Architecture Baseline v1.1; propose the repository-layer scope and obtain explicit approval before implementation. Proceed one step at a time. Do not advance to security foundation, seed, lifecycle or later phases prematurely.
