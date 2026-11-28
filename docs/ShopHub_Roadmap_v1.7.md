# ShopHub — Full-Stack QA Playground
## Project Roadmap
Version 1.7 | 2026-11-28 | Phase 04 IN PROGRESS — Part 6 CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS; Part 7 NEXT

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
| 4 | Repository Layer | CLOSED — PASS |
| 5 | Database Security Foundation | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS |
| 6 | Deterministic Baseline & Readiness | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS |
| 7 | Database Lifecycle Management | NEXT |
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
- Native runtime, SQLite and Drizzle operations, Argon2id, TypeScript, production build, limited application smoke and repository integrity passed during Part 1. Persistent database foundation, schema/migrations and repositories were subsequently implemented and validated in Parts 2–4; later lifecycle capabilities remain pending.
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
- Phase 04 remains IN PROGRESS; Parts 1–4 closure does not satisfy the phase exit criterion. All AD-001–AD-073 and later phase scopes remain unchanged. Architecture Baseline v1.1 remains the approved architectural reference; its historical progress notes are retained as a point-in-time record.

### Part 4 — Repository Layer progress

| Step | Name | Status |
|---|---|---|
| 1 | Repository Layer Audit & Scope Review | CLOSED — PASS |
| 2 | Repository Contracts & Design | CLOSED — PASS |
| 3 | Repository Foundation | CLOSED — PASS |
| 4 | Domain Repository Implementation | CLOSED — PASS |
| 5 | Repository Integration & Validation | CLOSED — PASS |
| 6 | Final Repository Review & Approval | CLOSED — PASS |

Steps 1–2 closed on 2026-11-24. Steps 3–6 and the technical closure of Part 4 were subsequently approved by the user; Part 4 is CLOSED — PASS as of 2026-11-28. The initial read-only audit covered 10/10 review areas. The design review completed all four checkpoints with explicit approval:

| Checkpoint | Name | Status |
|---|---|---|
| CP-01 | Transaction Context & Foundation Simplicity | CLOSED — PASS |
| CP-02 | Recovery of Original Query Contracts | CLOSED — PASS |
| CP-03 | Conditional Writes & No-op Decisions | CLOSED — PASS |
| CP-04 | Final Contract Adjustments & Approval | CLOSED — PASS |

- Approved technical reference: the CP-04 Final Contract Adjustments & Approval consolidated report, dated 2026-11-24 (11/11 deliverables reviewed and accepted), consolidated in `docs/ShopHub_Repository_Layer_Approved_Design_v1.0.md`. Preserve these references alongside Architecture Baseline v1.1.
- Repository Foundation and Category Repository, Product & Inventory Repository, User Repository, Session Repository, Shopping Cart Repository and Orders & Payments Repository were implemented and validated. Six synchronous, server-only domain repositories cover nine entities, without inter-repository imports, generic/base repositories, factories or new dependencies. Foundation consists of `server/database/repository-context.ts` and `server/database/repository-types.ts`; `orm.ts`, `index.ts`, schema and migrations were preserved.
- Explicit opaque read and transaction contexts, private identity/lifecycle tracking, restricted executors, service-owned transaction boundaries, rejection of nested transactions and preservation of the first observed failure. No implicit transactions, retries, connection recovery or lifecycle operations inside repositories.
- Five query contracts recovered and approved; separate list/count with shared predicates, literal ASCII-case-insensitive search, explicit sorting and safe pagination. REST `totalItems` is canonical; the historical `totalResults` to `totalItems` documentation correction remains pending and non-blocking.
- Conditional writes distinguish APPLIED, UNCHANGED and NOT_APPLIED; conditional deletes distinguish DELETED and NOT_APPLIED. Version checks precede no-op decisions; no-op timestamps and versions are preserved; overflow is rejected. Guest capability rotation requires a distinct hash and does not extend existing expiry or change content version. Repeated cancellation and completion retain their distinct approved behavior.
- Inventory uses a grouped returnable-quantity query owned by Order Repository, coordinated by the caller without N+1 queries. Explicit positive field lists (`Pick`) for NewOrder, NewOrderItem and NewPayment protect historical write contracts. Permanent Service Layer implementation remains deferred.
- Step 4 completed the approved sequence: 4.1 Category; 4.2 Product & Inventory; 4.3 User & Session; 4.4 Shopping Cart; 4.5 Orders & Payments. Steps 1–2 involved no implementation or runtime validation; subsequent implementation and validation approvals are recorded separately.

| Step 5 integration validation | Result |
|---|---|
| Block A — Cross-Repository Atomicity & Rollback | 9/9 PASS |
| Block B — Inventory & Query Composition | 4/4 PASS |
| Block C — SQLite Concurrency & Contention | 8/8 PASS |
| Total | 16 validation scenarios; 21/21 reported validation cases PASS |

- No identified SUT defects or known technical blockers. Step 6 confirmed compliance with the approved scope and repository integrity through a read-only review. Step 5 introduced no permanent changes; its temporary harnesses and databases were removed.
- SQLITE_BUSY contention and exception propagation were successfully validated. SQLITE_LOCKED runtime propagation was not validated because it could not be reproduced under the current representative SQLite configuration; this limitation was explicitly accepted as non-blocking. Bounded whole-transaction retry remains a future Service Layer responsibility. The Node.js module detection warning remains non-blocking.
- Historical limitations remain applicable, including search performance not established by benchmarks, Linux/Docker validation deferred to Phase 09, and the documentary corrections noted above. No unexecuted checks are reported as PASS.
- Parts 1–3 were committed and pushed before Part 4. At the Step 6 read-only review, branch `master`, HEAD and local `origin/master` were `c1fd2abafa7f2500f5897f0952a354ae8029804d` (`feat(database): implement ShopHub persistence foundation and schema`), with divergence 0/0, no tracked modifications or staged changes, and Part 4 files untracked. No fetch was performed. Part 4 was subsequently committed and pushed to `master` as `02ef3d68d9e70eed44aa5376cf4fd317de0d87db` (`feat(database): implement ShopHub repository layer`).

### Part 5 — Database Security Foundation progress

Part 5 closed on 2026-11-28 with explicit user approval: CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS. Scope and design were approved before implementation. Step 6 — Implementation and Step 7 — Final Review & Approval are closed.

| Step 6 implementation block | Status | Successful assertions |
|---|---|---:|
| 1 — Master Key & Cryptographic Foundation | CLOSED — PASS | 142 |
| 2 — Password Hashing Foundation | CLOSED — PASS | 125 |
| 3 — Database Migration & System State | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATION | 86 |
| 4 — Security Generation Foundation | CLOSED — PASS | 138 |
| 5 — Database Security Initialization | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATION | 123 |
| Total | 0 failed assertions | 614 |

- The assertion total aggregates individual validation runs, not independent test cases; Block 5 includes one source-preservation assertion. TypeScript compatibility passed in each block. No SUT defects or known technical blockers were identified.
- Implemented canonical 32-byte master-key decoding and generation, SHA-256 master-key identity, purpose-separated HKDF-SHA256 keys, HMAC-SHA256 and constant-time comparison. Stable historical checkout-subject key derivation remains independent of security generation; functional credential flows are not implemented by this closure.
- Implemented reusable password policy and Argon2id hashing/verification with explicit approved parameters: 19456 KiB memory, time cost 2, parallelism 1, 16-byte salt and 32-byte hash. Password creation policy preserves exact input, requires 15–128 Unicode code points and at most 512 UTF-8 bytes. No new dependencies.
- Added `npm run db:migrate` and `npm run db:security:init`. Migration establishes the technical singleton and database identity for a recognized new instance; existing instances undergo schema, history, identity and security-generation consistency checks. The current migration runner rejects incompatible or pending history on existing instances; future schema-upgrade support is not established.
- Implemented authenticated security-generation documents, exclusive file creation, canonical serialization, MAC verification and database/configuration identity matching. Security initialization requires a recognized migrated, unseeded instance with empty domain tables, no maintenance marker and uninitialized security metadata. It updates only masterKeyId, activeGenerationId and activeGenerationEpoch, preserves REQUIRED status and null baseline/completion fields, and rejects repeated initialization without repair or regeneration.
- Filesystem persistence and SQLite updates are separate operations, not globally atomic. Incomplete evidence is preserved and incompatible states are rejected; recovery and rotation remain assigned to Part 7.
- Twelve permanent implementation files: modified `package.json`, `server/config/environment.ts`, `server/database/index.ts`; added `scripts/database/database-checks.ts`, `scripts/database/migrate.ts`, `scripts/database/security-init.ts`, `server/database/system-state.ts`, `server/security/cryptography.ts`, `server/security/index.ts`, `server/security/password-policy.ts`, `server/security/password.ts`, `server/security/security-generation.ts`. Schema, official migrations, Domain Repositories, Repository Foundation, dependency declarations and lockfile remain unchanged from Part 4.
- Block 3 V06 remains BLOCKED with partial coverage: real SQLite locking failure and incomplete-database rejection verified; mid-migration rollback and the migration-to-identity interruption window were not exercised. Block 5 V06 remains BLOCKED with partial coverage: real SQLite locking failure, prepared incomplete-state rejection and evidence preservation, resource cleanup and exclusive access at a sampled point verified; actual generation-file write failure and process interruption between filesystem and SQLite were not reproduced. Both limitations were explicitly accepted as non-blocking. No additional validation is required for Part 5 closure; do not report either V06 as PASS.
- Block 5 integration exercised five migrations and sixteen security initializations on isolated temporary instances. Temporary validation harnesses and bundles were removed. The final focused read-only review passed implementation scope, architectural integrity, repository integrity, temporary-resource inspection and Git-state checks. No new runtime validation was executed during Step 7. The external Block 5 review patch remains a deliverable, not an abandoned repository resource.
- Historical limitations remain applicable: unverified SQLITE_LOCKED propagation, non-blocking Node.js module detection warning, unbenchmarked search performance, documentary totalResults/totalItems correction, conditional security risks, legacy lint/regression observations and deferred Linux/Docker validation in Phase 09.
- At Step 7, branch `master`, HEAD and local `origin/master` were `02ef3d68d9e70eed44aa5376cf4fd317de0d87db`, divergence 0/0, three modified tracked files, nine untracked files and no staged changes. No fetch was performed. Part 5 technical closure was approved; subsequently committed and pushed to `master` as `3300eed` (`feat(database): implement ShopHub security foundation`), with a clean working tree confirmed by the user before Part 6.
- Deterministic seed, readiness, complete lifecycle management and functional authentication/authorization are not implemented by Part 5. Phase 04 remains IN PROGRESS; Parts 6–8 retain their approved scope.

### Part 6 — Deterministic Baseline & Readiness progress

Part 6 closed on 2026-11-28 with explicit user approval: CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS. Steps 1–5 (Scope & Design Review, Focused Repository Inspection, Implementation Design & Approval, Implementation & Validation, Final Review & Approval) are closed.

| Step 4 implementation block | Final status | Validation evidence |
|---|---|---|
| 1 — Deterministic Baseline & Seed | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS | V01–V05 PASS; V06–V07 partial coverage accepted |
| 2 — Database Verification & Readiness | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS | V01–V05 and V07 PASS; V06 BLOCKED with partial coverage after investigation |
| 3 — Application Startup Integration | CLOSED — PASS | V01–V05 PASS across validation runs |

- Added explicit `npm run db:seed`: three categories, twelve original products and one ADMIN (`admin-1`, default email `admin@shophub.local`, externally supplied password hashed with Argon2id). Baseline version `1`, fixed functional timestamps 2026-01-01T00:00:00.000Z, USD minor units, product version 0, stock 20 except products 4 and 9 (zero), total stock 200. Other domain tables remain empty. ADMIN password hash uses a random salt; initialization completion records actual completion time.
- Seed uses direct schema operations, not Domain Repositories, and transitions REQUIRED to READY in the same transaction as baseline insertion. Identical repeated seed is a no-op; drift, incompatible metadata or credentials are rejected without overwrite. Rollback after a controlled insertion failure and successful subsequent seed were demonstrated.
- Added `npm run db:verify` and shared `checkDatabaseReadiness()`: canonical paths, maintenance boundary, existing database, migration history, schema layout, identity, authenticated security generation, master key, READY status, compatible baseline version, completion timestamp and active ADMIN. Dedicated readonly/fileMustExist SQLite connection with deferred read transaction and cleanup; no implicit repair. Explicit verification adds integrity_check and foreign_key_check; startup does not. Legitimate functional changes are accepted; exact baseline comparison belongs to seed. Seed credentials are not required for verification or startup.
- Shared database checks were moved to `server/database/database-checks.ts` and reexported from the existing scripts module without changing their behavior. Existing migrate, security:init and seed commands passed compatibility checks.
- Added npm predev/prestart readiness preflight with development/production environment selection before configuration loading. Actual development and production startup returned HTTP 200 on `/`; both commands rejected a REQUIRED instance without listening or modifying it. Build passed without operational database, secrets or seed credentials. TS2540 was corrected using `Object.assign(process.env, { NODE_ENV: mode })`; TypeScript, build and production startup passed after correction. Development and fail-closed results were retained from the earlier run under the approved focused revalidation scope.
- Nine permanent files: modified `package.json`, `scripts/database/database-checks.ts`, `server/database/system-state.ts`; added `scripts/database/seed.ts`, `scripts/database/startup-check.ts`, `scripts/database/verify.ts`, `server/database/baseline.ts`, `server/database/database-checks.ts`, `server/database/readiness.ts`. No changes to dependencies, lockfile, schema, official migrations, Domain Repositories or frontend.
- Block 1 reported 73 successful assertions and one failed assertion across harness runs (TypeScript separately passed). V06 tested an empty password variable, not literal absence separately. V07 demonstrated transactional rollback and rejection under an existing exclusive lock, but not exclusivity throughout the entire seed operation. An earlier concurrent-write recovery probe failed for an undetermined reason; separated recovery and contention checks passed. These limitations were explicitly accepted; the unexplained assertion is not a confirmed SUT or harness defect.
- Block 2 reported 109 successful assertions and two failed assertions across initial runs: one corrected harness error and one unexpected CHECK verification result. Focused investigation reproduced the same persisted negative stock on read-write and readonly connections, with ignore_check_constraints disabled: read-write integrity_check detected the violation, readonly returned ok. Codex identified the cause in the bundled SQLite native source. Foreign-key violation detection passed. V06 was explicitly reclassified BLOCKED with partial coverage due to the SQLite readonly limitation; no duplicate manual CHECK validation or read-write verification was added. db:verify is not an exhaustive guarantee of all persisted CHECK constraints.
- Supported startup uses npm lifecycle scripts; direct Next CLI bypass is outside the supported flow. The preflight-to-listen interval assumes no concurrent offline lifecycle operation; stronger lifecycle coordination remains Part 7 scope. These boundaries were explicitly accepted. Linux/Docker runtime validation remains deferred to Phase 09.
- Temporary harnesses, instances and processes were reported cleaned up; the preexisting .next directory was preserved. Sandbox path canonicalization required explicitly authorized isolated execution outside the sandbox. A Windows path escaping harness error was corrected. The user verified nine expected files in git status --short; the cause of the transient VS Code 10,000-change display was not established. No open technical blockers remain. Part 6 commit and push are pending.
- Part 7 retains approved lifecycle management scope; Part 8 retains final database validation and approval. No functional authentication, REST API, frontend integration or health endpoint is implied by Part 6 closure. Historical limitations from Parts 1–5 remain applicable.

### Working agreement
ChatGPT acts as architect and reviewer; Codex implements approved work in the local repository; the user validates locally. Proceed one step at a time: analyze, propose, approve, implement, validate. No unapproved changes, speculative refactoring, dependencies or test execution by Codex. Codex may perform explicitly authorized technical validations; ChatGPT may prepare roadmap updates directly. Request complete diffs for all modified files. Communication and Codex prompts in Spanish; repository code, names, comments and documentation in English. Use one numbered ChatGPT and Codex session per phase where practical. Close each phase with an updated roadmap and a self-contained continuity prompt.

### Next action
Phase 04 — Part 7 — Database Lifecycle Management is NEXT. Complete Part 6 commit and push with separate user authorization, then begin Part 7 with a scope review against Architecture Baseline v1.1 and the implemented foundations after receiving the continuity prompt and user approval. Part 8 and subsequent phases retain their approved scope and sequence. Architecture Baseline v1.1 and Repository Layer Approved Design v1.0 remain unchanged.
