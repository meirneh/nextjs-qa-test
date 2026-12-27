# ShopHub — Full-Stack QA Playground
## Project Roadmap
Version 2.3 | 2026-12-27 | Phase 09 technical closure — PASS WITH ACCEPTED VALIDATION LIMITATIONS; Phase 10 NEXT

### Mission
Extend the existing ecommerce application into a stable, reproducible, locally controlled full-stack system under test (SUT). Preserve existing functionality and enable manual, UI, REST API, database, integration, E2E, security, accessibility, performance and CI/CD testing. Future automation frameworks are separate projects, not the current development objective.

Repository: https://github.com/meirneh/nextjs-qa-test

### Roadmap

| Phase | Name | Status | Deliverable / exit criterion |
|---|---|---|---|
| 01 | Planning | CLOSED | Mission, scope and workflow established. |
| 02 | Repository Audit | CLOSED | Read-only inventory, technical gaps and existing test limitations reviewed. |
| 03 | Architecture Design | CLOSED | Approved functional scope, data model, API contracts, security, environment and validation strategy. |
| 04 | Database Implementation | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS | Compatible persistence stack, schema, repositories, migrations, Argon2id ADMIN seed, master key, security generation, readiness metadata and controlled database lifecycle validated. |
| 05 | REST API Implementation | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS | Business services, 44 REST operations, validation, error contracts, OpenAPI/Swagger, health and logging; protected capabilities remain fail-closed until Phase 07. |
| 06 | Frontend Integration | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS | Existing ecommerce flows and ten administrative pages progressively integrated with REST and persistent data; protected capabilities remain fail-closed. |
| 07 | Authentication & Authorization | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS | Registration, login, logout, persistent sessions, RBAC, cookies, CSRF, guest credentials and rate limiting validated. |
| 08 | Validation & Stabilization | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS | Local functional and integration checks, regression, persistence, recovery, fault injection, build and external QA contract validated. |
| 09 | Docker & CI/CD Readiness | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS | Containerized SUT and isolated automated startup, initialization, validation and teardown in GitHub Actions. |
| 10 | Documentation | NEXT | SRS, adapted STD, setup, architecture, API, data lifecycle, local/Docker/CI usage and known limitations documented. |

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

### Phase 04 — Database Implementation (closed 2026-11-29)

The following sections preserve historical implementation and validation evidence. References to pending work within earlier Parts describe their status at the time of their respective closures; the final status is recorded in Parts 7–8 below.

| Part | Name | Status |
|---|---|---|
| 1 | Persistence Platform Compatibility | CLOSED — PASS |
| 2 | Database Foundation | CLOSED — PASS |
| 3 | Database Schema & Migrations | CLOSED — PASS |
| 4 | Repository Layer | CLOSED — PASS |
| 5 | Database Security Foundation | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS |
| 6 | Deterministic Baseline & Readiness | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS |
| 7 | Database Lifecycle Management | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS |
| 8 | Final Database Validation & Approval | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS |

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
- Native runtime, SQLite and Drizzle operations, Argon2id, TypeScript, production build, limited application smoke and repository integrity passed during Part 1. Persistent database foundation, schema/migrations and repositories were subsequently implemented and validated in Parts 2–4; later lifecycle capabilities were still pending at that point.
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
- At that point, Phase 04 remained IN PROGRESS; Parts 1–4 closure does not satisfy the phase exit criterion. All AD-001–AD-073 and later phase scopes remain unchanged. Architecture Baseline v1.1 remains the approved architectural reference; its historical progress notes are retained as a point-in-time record.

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
- Deterministic seed, readiness, complete lifecycle management and functional authentication/authorization are not implemented by Part 5. At that point, Phase 04 remained IN PROGRESS; Parts 6–8 retain their approved scope.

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
- Supported startup uses npm lifecycle scripts; direct Next CLI bypass is outside the supported flow. The preflight-to-listen interval assumes no concurrent offline lifecycle operation; stronger lifecycle coordination was subsequently implemented in Part 7. These boundaries were explicitly accepted. Linux/Docker runtime validation remains deferred to Phase 09.
- Temporary harnesses, instances and processes were reported cleaned up; the preexisting .next directory was preserved. Sandbox path canonicalization required explicitly authorized isolated execution outside the sandbox. A Windows path escaping harness error was corrected. The user verified nine expected files in git status --short; the cause of the transient VS Code 10,000-change display was not established. No open technical blockers remain. Part 6 was subsequently committed and pushed as `69790d24`.
- Part 7 retains approved lifecycle management scope; Part 8 retains final database validation and approval. No functional authentication, REST API, frontend integration or health endpoint is implied by Part 6 closure. Historical limitations from Parts 1–5 remain applicable.

### Part 7 — Database Lifecycle Management

CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS. All five Steps (Scope & Design, Focused Inspection, Implementation Design, Implementation & Validation, Final Review & Approval) were approved before Part 8. Final review reused approved evidence without additional Codex execution.

| Implementation block | Final status | Evidence |
|---|---|---|
| 1 — Maintenance & Recovery Foundation | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS | Process interruption and recovery validated; V02.08 and V03.11 limitations accepted |
| 2 — Database Reset & Baseline Restore | CLOSED — PASS | 8 PASS, 0 FAIL, 0 BLOCKED |
| 3 — Database Backup & Restore | CLOSED — PASS | 8 PASS, 0 FAIL, 0 BLOCKED |
| 4 — Targeted Cleanup | CLOSED — PASS | 6 PASS, 0 FAIL, 0 BLOCKED |

**Block 1 — Maintenance & Recovery Foundation**

- Persistent operational lock in `state/operational-lock.sqlite`; shared locking for runtime, verify and cleanup; exclusive locking for migrate, security:init, seed, reset, restore-baseline, backup, restore and recover. Runtime preload protects the effective Next.js process.
- Maintenance markers (PREPARING, REPLACING, PROMOTING, VERIFYING), canonical path validation, staging, quarantine, database replacement, security generation rotation and evidence-based recovery. Incomplete or incompatible states fail closed.
- Recovery commands: `npm run db:recover` and `npm run db:recover -- --use-previous --confirm-operation=<operation-id>`. Actual process interruptions, candidate recovery, rejection of invalid artifacts and explicit previous-database recovery with a new generation were validated. Persistent data is preserved; sessions and guest/pending carts are removed where applicable.
- V02.08: a worker surviving its parent could not be reproduced; no protection loss was observed. V03.11: recovery confirmed through independent evidence, but final Node exit code was not captured because the npm launcher timed out. Durability evidence covers process interruption, not OS crash or power loss. No global SQLite/filesystem atomicity or detection of coherent rollback of the entire operational bundle is claimed. Linux/Docker validation remains deferred to Phase 09.
- Committed and pushed as `1b2f081` (`feat(database): implement maintenance and recovery foundation`).

**Block 2 — Database Reset & Baseline Restore**

- `npm run db:reset` creates a migrated and secured REQUIRED database with new identity and security generation, nine empty domain tables, no ADMIN or baseline, and no seed password requirement. Startup is rejected until seed completes.
- `npm run db:restore-baseline` creates a READY baseline version 1 database with three categories, twelve products, one Argon2id ADMIN and total stock 200. New identity and generation; previous functional data removed from active state and previous database preserved in quarantine.
- Both operations use exclusive locking, staging, maintenance markers and approved replacement. Missing or invalid restore-baseline password is rejected without changing the active database or creating operational artifacts. `--yes` is restricted to the approved isolated CI context; local simulation passed, real GitHub Actions runner validation is deferred to Phase 09.

**Block 3 — Database Backup & Restore**

- `npm run db:backup` is offline under exclusive locking, with WAL checkpoint, closed connections, consistent SQLite copy, integrity and foreign-key checks, SHA-256 checksum and manifest. Only complete backups are published at `backups/<backupId>/shophub.sqlite` and `backups/<backupId>/manifest.json`. Functional data, identity and generation remain unchanged; master key, secrets and generation file are excluded.
- `npm run db:restore -- <backupId>` validates backup ID, manifest, checksum, schema, migration history and master key identifier before staged replacement. Users, password hashes, catalog, stock, account carts, cart items, orders, order items, payments and idempotency data are preserved; sessions and guest/pending carts and their items are removed. Generation rotates; master key identifier and historical checkout subject key are preserved. Original backup is retained, previous active database quarantined, and final verification performed.
- Individual rejection checks passed for invalid checksum, invalid manifest, incompatible master key identifier, schema version and migration history. The defect “Backup accepts a REQUIRED database that cannot be restored” was fixed and functionally verified: REQUIRED is rejected without backup, marker or new artifact creation.
- A Codex resource interruption occurred after functional validation had completed; recovered evidence confirmed completion including final verify, and only outstanding cleanup was performed. No tests were repeated. Restore supports compatible schema/history only; general backup upgrade support is not established. Checksum provides integrity, not cryptographic manifest authenticity.

**Block 4 — Targeted Cleanup**

- `npm run db:cleanup -- sessions`, `npm run db:cleanup -- guest-carts`, `npm run db:cleanup -- all`. Explicit scope validation, shared operational lock, online execution, canonical path, maintenance and readiness checks. Expired/revoked sessions use 24-hour retention from the earliest applicable timestamp; expired guest/pending carts and their items are removed by cascade. Account carts and persistent data are preserved.
- Consistent temporal cutoff; IMMEDIATE transactions with selection, eligibility revalidation and deletion in the same transaction. Maximum 100 primary records per batch, ten batches and 1000 primary records per scope per invocation, independent scope limits. Failed batch rolls back; previously committed batches and reported counts are preserved. Identity and generation remain unchanged.
- TypeScript, ESLint and Git whitespace checks passed. V01–V06 all PASS: session eligibility (four removed, three preserved); guest cart eligibility and cascade (two carts, four items removed); batch limits (1050 eligible records per scope, ten batches of 100, then 50, then zero); failed-batch rollback (100 committed, second batch rolled back, remaining 150 subsequently removed); online protection (HTTP 200 before and after cleanup under npm start, maintenance and REQUIRED rejected); identity, generation ID, epoch, master key identifier, historical checkout subject key and READY preserved. Final verify exit code 0.
- Temporary harness instrumentation and fault injection did not modify SUT code or schema. No permanent validation changes, temporary validation artifacts or processes remained. Block 4 modified `package.json` and added `scripts/database/cleanup.ts` and `server/operations/cleanup.ts`.

Blocks 2–4 were committed together at Phase 04 closure as `3e03adc` (`feat(database): complete database lifecycle management`): 16 files changed, 637 insertions, 19 deletions, nine new files. Push to `origin/master` succeeded on 2026-11-29; the user confirmed clean and synchronized Git status. Git commit-graph and Windows LF/CRLF warnings were non-blocking.

### Part 8 — Final Database Validation & Approval

CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS. Technical closure approved on 2026-11-29. Final assessment reused the approved Parts 1–7 evidence; no new implementation, repository audit, runtime tests or Codex execution was required.

| Step | Result |
|---|---|
| 1 — Scope Review | CLOSED — APPROVED |
| 2 — Final Database Review & Approval | CLOSED — APPROVED |
| 3 — Repository Integration | CLOSED — PASS |
| 4 — Roadmap Update & Phase Closure | Final closure recorded in v1.8; publication pending |

- All nine exit-criterion elements are covered: compatible persistence stack, schema, repositories, migrations, Argon2id ADMIN seed, master key, security generation, readiness metadata and controlled lifecycle. This is requirements coverage, not a test pass rate. Integration evidence includes restore-baseline, backup/restore, recovery, online cleanup and application startup.
- All ten planned database commands are implemented and validated within their approved scopes: migrate, security:init, seed, verify, reset, restore-baseline, backup, restore, recover and cleanup. Explicit preparation remains migrate → security:init → seed → verify → start. Build remains independent of operational database and secrets.
- No known open SUT defects or active technical blockers at technical closure. All previously accepted limitations remain in force, including partial/BLOCKED validations in Parts 5–6, readonly integrity_check limitations, unverified SQLITE_LOCKED propagation, unbenchmarked search, historical documentary correction, conditional security risks, legacy lint/regression observations, future migration/backup upgrade limitations and Part 7 recovery/durability boundaries. Direct Next CLI bypass remains unsupported. Linux, Docker and real CI validation remain assigned to Phase 09.
- Repository integration baseline: `master`, `3e03adc`, pushed and clean as confirmed by the user before the roadmap update. Relevant preceding commits: `02ef3d68` (repository layer), `3300eed` (security foundation), `69790d24` (deterministic baseline/readiness), `1b2f081` (maintenance/recovery foundation). Publication of this roadmap is a separate documentation activity.
- Phase 04 technical exit criterion is satisfied with accepted validation limitations. No functional REST API, Service Layer, frontend integration, authentication or authorization implementation is implied by this closure. Phase 05 may begin after roadmap publication and user approval.

### Phase 05 — REST API Implementation (closed 2026-12-11)

CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS. The approved REST scope is implemented, documented and validated within the phase boundaries. Protected capabilities remain fail-closed until Phase 07; this closure does not imply effective authentication or authorization.

| Part | Name | Status |
|---|---|---|
| 1 | REST Foundation | CLOSED |
| 2 | Catalog & Inventory | CLOSED |
| 3 | Identity & User Management | CLOSED |
| 4 | Shopping Cart | CLOSED |
| 5 | Order Management | CLOSED |
| 6 | Operational API & Documentation | CLOSED — accepted validation limitations |
| 7 | Final Integration | CLOSED |

- Business services, 44 REST operations, server-side validation, error contracts, health and logging are implemented. OpenAPI 3.1.2 documents 44 unique operation IDs, eight tags and four cookie security schemes. OpenAPI validation passed 6/6; temporary validation tooling was not retained as a dependency.
- Health validation passed 7/7 within the approved scope. Negative states were exercised through the real handler and isolated database because of the startup gate; readonly evidence was static. Swagger UI uses local assets, same-origin requests and the X-ShopHub-Request: 1 interceptor, without remote validation or security bypass.
- Part 6 repository integration: `5101fd6` (`feat: implement operational APIs and Swagger UI documentation`).

#### Part 7 — Final Integration

| Step | Result |
|---|---|
| 1 — Scope Review & Integration Plan | CLOSED |
| 2 — Contract Alignment | CLOSED |
| 3 — Dependency Security Review | CLOSED |
| 4 — Production Build Validation | CLOSED |
| 5 — Final Integration & Phase Closure | CLOSED |

- OBS01: order history GET failure logging aligned with the contractual operation ID `listOrders`. OBS02: no change required; checkout Idempotency-Key Route Handler integration remains unconfirmed because the security boundary fails closed before service invocation. Revisit during Phase 07.
- Targeted transitive dependency updates: cross-spawn 7.0.6 → 7.1.2 and source-map-js 1.2.1 → 1.3.0. User-confirmed `npm audit --omit=dev` reported zero vulnerabilities. Remaining 16 development vulnerabilities (12 moderate, four high) were explicitly deferred for the controlled local environment. Avoid public exposure of affected development tools and untrusted inputs; reconsider when exposure changes, particularly in Phase 09. Breaking drizzle-kit downgrade through `npm audit fix --force` was rejected. Existing Swagger UI React 19 peer warnings remain non-blocking within validated scope.
- Turbopack production compilation and TypeScript passed, including 26/26 static pages, both with and without `.env`. The original `.env` was restored. The second build may have reused cache or inherited environment variables; clean isolated build independence is not established.
- Swagger UI operation expansion failed at runtime under Turbopack with `TypeError: aV.refract is not a function`, consistent with the earlier development failure. Webpack production build passed, including TypeScript and 26/26 static pages; production startup and interactive Swagger UI validation passed. GET /api/v1/products returned HTTP 200 and real product data through Swagger UI with the same-origin request and required header. Webpack is now explicitly selected in both dev and build scripts. Internal root cause remains unconfirmed; no further investigation required for this scope.
- Health API reported UP during production runtime validation before the Webpack rebuild; HTTP status was not independently captured in that check. Production startup passed with both bundlers. Node MODULE_TYPELESS_PACKAGE_JSON warning remains non-blocking. The permanent build script was statically verified against the already executed Webpack command; redundant runtime validation was not repeated.
- Phase 09 retains clean isolated build validation using the final Webpack configuration, Linux/Docker compatibility and real CI runner validation. Phase 08 retains broader regression and stabilization. Earlier accepted Phase 04 limitations remain applicable unless explicitly resolved.
- Final repository integration: `master`, `c4aa46a` (`fix: align order logging, resolve dependency vulnerabilities and stabilize production build`), three files changed, nine insertions and nine deletions. Push to origin/master succeeded; the user confirmed clean and synchronized working tree. No active technical blockers within Phase 05 scope.

### Phase 06 — Frontend Integration (technical closure 2026-12-12)

PASS WITH ACCEPTED VALIDATION LIMITATIONS. Technical scope completed and final integration review approved. Repository publication and formal phase closure remain pending at the time of this update.

| Part | Name | Status |
|---|---|---|
| 1 | Frontend Integration Foundation | CLOSED — PASS |
| 2 | Storefront Catalog Integration | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS |
| 3 | Shopping Cart Integration | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS |
| 4 | Checkout & Confirmation Integration | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS |
| 5 | Admin Dashboard Integration | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS |
| 6 | Final Integration & Phase Closure | Final review approved; roadmap publication and Git integration pending |

- Part 1: centralized browser REST client, same-origin credentials, request guard, RFC 9457 error handling and abort support. TypeScript validation passed. No new dependencies.
- Part 2: catalog and product details use persistent REST data instead of static product data. Search, category, availability, price filters, sorting, detail loading, out-of-stock and missing-product behavior passed local validation. Twelve products and three categories confirmed. Multi-page pagination and forced request errors remain unverified.
- Part 3: backend-authoritative cart and summary, versioned mutations, conflict recovery and availability gating; legacy localStorage cart removed from active flows. Seven approved validation activities passed, including expected fail-closed behavior. Successful guest cart initialization, persistence, mutations, stock and conflict handling remain deferred to Phase 07.
- Part 4: checkout confirmation token and in-memory idempotency recovery, simulated APPROVED/REJECTED payment scenarios, real order submission and order detail retrieval replace simulated persistence. Seven approved validation activities passed within fail-closed scope. Successful checkout, payment outcomes, order retrieval, replay, error classification and inventory/cart consistency remain unverified. Recovery state is not retained across reloads. Phase 05 Idempotency-Key handler limitation remains open.
- Part 5: ten administrative pages implemented across Overview, Products, Categories, Inventory, Users and Orders. Overview uses eight paginated metadata requests and canonical totalItems. Administrative forms, filters, pagination, confirmations, stock/version management, user role/deactivation and eligible order transitions are implemented. Server layout prevents mounting protected children until authentication is available; no temporary identity or security bypass. Successful administrative operations remain unverified.
- Part 5 final validation: 6/6 approved activities passed: TypeScript, Webpack production build, development startup, admin fail-closed access, six-section admin navigation and storefront regression smoke. Build generated 33/33 static pages and listed all ten administrative routes. Admin route returned HTTP 200 with unavailable-access shell and no private content; global cart request returned expected HTTP 503. Creation/detail admin routes were confirmed in build, not independently exercised at runtime. Storefront smoke passed with an observed product-detail loading delay of unconfirmed cause.
- Part 6 final integration review approved; no additional implementation or repeated validation required. No known blocking issue for technical closure within the approved scope. Git integration is not yet verified; no final commit hash or push result is claimed.

#### Dependencies and accepted limitations

- Phase 07: implement authentication, persistent sessions, RBAC, guest credentials, CSRF and rate limiting; integrate identity, logout, authorization recovery, guest cart persistence and merge. Validate successful cart, checkout, payment, order and administrative flows, including idempotency, concurrency, conflict recovery and authorization boundaries. Complete required customer order history and cancellation capabilities according to the approved architecture.
- Concrete Phase 07 dependency: GET /products, GET /products/{productId}, GET /categories and GET /categories/{categoryId} currently select public representations. Existing admin service methods and DTOs must be selected using authenticated ADMIN identity, including permitted archived visibility/detail access. Do not invent version or archivedAt fields in the frontend or bypass security. No Phase 05 reopening required.
- Accepted static-review limitations: product conflict recovery after failed reread, direct product-form authorization error handling, URL filter synchronization/default pagination, price filter conversion, cancellation of pending reads, transient stale detail state, success-message persistence, inventory recovery UX, user draft/error UX and order DTO/date/error presentation. Order mutation recovery blocks repeated requests until a successful manual reload; the modal confirmation may remain visually enabled while the handler blocks it. Reassess relevant behavior during Phase 07 and minor usability during Phase 08, without automatic refactoring.
- Phase 08: broader regression, lint, pagination and error coverage; investigate product-detail loading delay, global CartProvider request in admin, MODULE_TYPELESS_PACKAGE_JSON and Next.js Image warnings only as warranted by impact. Development compilation overhead is a possible explanation for loading delay, not a confirmed root cause.
- Phase 09: clean isolated Webpack build independence, Linux/Docker and real CI validation remain pending. Earlier accepted limitations remain applicable unless explicitly resolved.

### Phase 07 — Authentication & Authorization (technical closure approved 2026-12-26)

PASS WITH ACCEPTED VALIDATION LIMITATIONS. Parts 1–5 were closed before final functional integration; Part 6 functional validation and final result were approved on 2026-12-26. Formal documentation publication and phase closure are pending at preparation of this revision. Earlier phase sections preserve historical status, not current pending implementation.

- Authentication, persistent sessions, RBAC, guest credentials, CSRF and rate limiting were within the approved phase scope. Earlier Parts 1–4 are recorded as closed in the continuity record; detailed individual validation totals are not reconstructed here. Preserve the approved Architecture Baseline v1.2 and Repository Layer Approved Design v1.1.
- Persisted empty guest cart decision: 45/45 PASS, with accepted limitations concerning real-time expiry, curl versus browser cookie lifecycle, single-distinct-product clear coverage and sequential stale versions rather than true concurrency.
- Part 5 — Frontend Authentication Integration: 7/7 Steps closed, PASS WITH ACCEPTED LIMITATIONS. Customer Account Integration: 6/6 activities, 20/20 functional validations PASS, code review and TypeScript PASS; commit f4d044f pushed to master. Customer profile, order history/details, eligible cancellation, session recovery and customer isolation integrated.
- Admin Authorization Integration: server-side entry protection, identity, protected navigation, logout, safe returnTo, catalog authorization and centralized 401/403 recovery integrated. Admin access/navigation: 7 PASS, 1 FAIL (automatic navigation after logout; session removal succeeded and manual refresh confirmed GUEST). Accepted as non-blocking for Phase 08.
- Admin catalog authorization: 42/42 PASS. All four catalog GET handlers select public or administrative DTOs according to authenticated identity, including archived visibility and detail authorization. Some HTTP statuses were verified through JSON errors rather than independently in Network. Temporary catalog data cleanup completed.
- Admin session and authorization recovery: PASS; external/self-demotion, self-deactivation and inactive login rejection validated. Last active administrator protection: 7/7 PASS, HTTP 409 LAST_ACTIVE_ADMIN_REQUIRED. No exact aggregate count is available for recovery validation. Controlled restoration of the secondary QA administrator was approved and successful; only deactivated_at and updated_at were modified in an IMMEDIATE transaction while the server remained running (accepted deviation). This was test data maintenance, not a SUT feature.
- Part 5 final static review: six integration areas reviewed at d692368, all PASS WITH ACCEPTED LIMITATIONS; no relevant static defects or technical blockers identified. No runtime tests or file changes during that review. Latest confirmed pushed commit: d692368 (feat: integrate admin authorization and session recovery). No independently confirmed clean working tree is claimed.

#### Part 6 — Functional Integration & Phase Closure

| Scenario | Result | Evidence |
|---|---|---|
| Guest Purchase Lifecycle | PASS | Approved guest checkout, order confirmation and access after refresh, empty cart after purchase. |
| Customer Purchase Lifecycle | PASS WITH ACCEPTED LIMITATIONS | Guest cart retained through registration and authenticated session; approved checkout and matching customer order history/details. Manual navigation was required to return to the cart. |
| Administrative Order Lifecycle | PASS | Administrator located the customer order, completed it, and the customer saw COMPLETED after refresh; order and payment data remained consistent. |

All three integrated flows completed; no functional blocker identified in Part 6. No additional SUT implementation required. No new commit or push required for the manual validation itself. Chrome and Edge provided independent sessions, not formal cross-browser coverage.

#### Accepted limitations and Phase 08 candidates

- Preserve earlier accepted limitations unless explicitly resolved: non-exhaustive concurrency/stale responses, session expiry, fault injection, network recovery, customer cancellation recovery and pagination coverage. Do not infer exhaustive security or regression coverage from integrated happy paths.
- Intermittent authentication navigation (Already signed in, Redirecting to login, Rendering), including the observed admin logout navigation failure and registration success leading to an already-authenticated login page; root cause unconfirmed. Return to store did not restore the cart destination in the observed registration flow.
- Admin products default pagination may show one item per page; explicit pageSize recovered expected listing. Persistent success messages, temporary admin access-unavailable screen during successful recovery and development request latency remain observations; no formal performance assessment performed.
- Additional Part 6 UX observations: product details accessed via View Details rather than card/image; authenticated checkout personal fields not prefilled; admin orders lacks Order ID/Order Number search; completed admin order still displays Cancel Order and Complete Order controls that produced no observable action when clicked. Customer cancellation control disappeared after completion. HTML disabled attributes and backend invalid-transition rejection were not established by this manual check.
- Evaluate these observations proportionately in Phase 08; they are not automatic implementation tasks or independent mandatory gates. Earlier Phase 04–06 limitations and Phase 09 deferred work remain applicable unless explicitly resolved. Prioritize meaningful SUT regression and stabilization over repeated harness or procedural checks.

### Phase 08 — Validation & Stabilization (technical closure 2026-12-26)

PASS WITH ACCEPTED VALIDATION LIMITATIONS. Sessions 08.01 and 08.02 completed the approved stabilization scope. Earlier phase sections retain historical observations; the following records the current disposition.

| Activity | Result |
|---|---|
| Functional regression and defect corrections | CLOSED — PASS |
| ESLint | CLOSED — FAIL WITH ACCEPTED TECHNICAL LIMITATION |
| TypeScript and production build | CLOSED — PASS |
| Runtime recovery and representative production smoke | CLOSED — PASS |
| External QA Configuration Contract | CLOSED — SUPPORTED WITH ACCEPTED LIMITATIONS |
| Accessibility and recovery review | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS |
| Git integration | CLOSED — PASS |

- DEF-01: voluntary admin logout uses full-page replacement; protected navigation and logout validated. Root cause not conclusively established. DEF-02: admin products page size normalized independently (default 20, maximum 100); default 12-product listing and explicit page size 5 validated. DEF-03: disabled admin order action styling corrected; HTML disabled state and appearance validated without business-rule changes.
- Representative authentication/navigation regression passed. Storefront regression: 10 PASS; cart operations: 7/7 PASS, including refresh persistence, quantity changes, removal and clearing multiple distinct products. Earlier purchase and administrative order lifecycle evidence was reused rather than repeated. Transient authentication/rendering observations remain non-blocking.
- Development product-detail latency of approximately 5–13 seconds was observed with HTTP 200 responses. No concrete functional defect or exclusive root cause was established; no speculative optimization or additional defect was approved. Reassess only if relevant in Phase 09. Existing module-type and image warnings remain non-blocking.
- ESLint initially reported 73 errors and 19 warnings. Selected simple corrections were retained; React Hooks changes were reverted because of potential hydration and synchronization risks. TypeScript exposed an invalid configuration barrel import; direct Node startup exposed an unresolved alias in readiness. Both imports were restored. Last measured lint result: 66 errors and 4 warnings before the readiness restoration; expected final result: 67 errors and 4 warnings (21 fewer diagnostics than baseline), not rerun. Remaining lint findings are accepted, not resolved. Legacy regression is not certified fully green (historical 32/39 across browsers and targeted Chromium 9/9); no exhaustive new suite run is claimed.
- TypeScript passed. After runtime correction, development startup and Next.js 16.4.6 Webpack production build passed (36/36 static generation entries), and production startup, homepage, guest authentication state and 12-product catalog were confirmed. The configured origin is http://dev-default.localhost:3000; localhost:3000 was correctly rejected with ORIGIN_NOT_ALLOWED. The local build used .env; clean isolated build independence remains Phase 09. Compatibility of all standalone Node scripts was not exhaustively revalidated after lint corrections.
- External QA contract: consumer-owned SUT/API URLs, administrative credentials, cookie authentication, CSRF and instance configuration are supported by existing mechanisms. GET /api/health returned HTTP 200 with UP using explicit hostname resolution. Browser access to the configured hostname passed; resolution for external tools may require environment configuration. SHOPHUB_DB_PATH is a consumer-side setting derived from SHOPHUB_DATA_DIR/database/shophub.sqlite; direct external SQLite access was not verified. Document the mapping and hostname setup in Phase 10; Linux/Docker/CI validation remains Phase 09.
- Representative accessibility checks passed for keyboard navigation, visible focus, visible form labels, keyboard button activation and cart navigation. Cart is an independent page, so modal Escape behavior is not applicable. No WCAG certification or exhaustive accessibility audit is claimed.
- Recovery review reused Phase 04 database lifecycle, backup/restore and process interruption evidence, Phase 07 session/authorization evidence and Phase 08 cart/runtime checks. No repeated destructive operations were required. OS/power-loss recovery, true simultaneous concurrency, real-time expiry and earlier accepted recovery/fault-injection limitations remain unverified or non-exhaustive. Docker graceful shutdown and SIGTERM validation remain Phase 09.
- Git integration confirmed: 37c68a1 (admin logout and roadmap v2.1) and aabffb5 (admin UI stabilization and selected lint corrections; 19 files, 24 insertions, 33 deletions) pushed to origin/master. Final git status confirmed synchronized master and clean working tree before publication of this roadmap revision. No known technical blocker prevents Phase 08 closure within the approved scope.

### Phase 09 — Docker & CI/CD Readiness (technical closure 2026-12-27)

PASS WITH ACCEPTED VALIDATION LIMITATIONS. Sessions 09.01 and 09.02 completed the approved Docker and CI scope.

| Part | Name | Result |
|---|---|---|
| 1 | Scope & Repository Review | CLOSED — PASS |
| 2 | Build & Runtime Preparation | CLOSED — PASS |
| 3 | Docker Implementation & Validation | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS |
| 4 | CI Implementation & Validation | CLOSED — PASS WITH ACCEPTED VALIDATION LIMITATIONS |
| 5 | Final Integration & Phase Closure | Technical review PASS; roadmap publication pending |

- Standalone Webpack production build, compiled operational CLI, runtime preload and application root resolution implemented. Clean isolated Linux installation/build recovered the Windows native-toolchain validation limitation; TypeScript and 36/36 static generation entries passed. Runtime configuration is supplied at startup; .env is excluded from standalone packaging.
- Docker: pinned Node 24.17.0 Debian slim base, Linux amd64, multi-stage build, production dependency pruning, native dependencies, non-root UID/GID 10001, Node PID 1, configurable port and dedicated /var/lib/shophub volume. No new npm dependencies or Docker Compose. Explicit migrate → security:init → seed → verify → start lifecycle validated; no implicit initialization. Canonical Host header health check returned HTTP 200 UP. Catalog API returned 12 products; storefront rendering, registration, container recreation, persistent user and login validated.
- Graceful shutdown: RUNNING/DRAINING state, SIGTERM/SIGINT handlers, 503 NOT_READY during draining and 8000 ms forced timeout implemented. Docker stop with SIGTERM, exit 143, no observed OOM or forced termination, database integrity, restart and session persistence validated. No direct observation of draining HTTP 503, active-request draining, forced timeout or SIGINT; no explicit post-drain SQLite close hook or concurrent independent-instance runtime validation. These are accepted coverage limitations, not exhaustive shutdown certification.
- Docker and CI use SHOPHUB_ENV=ci, NODE_ENV=production, standard security profile, SHOPHUB_TRUST_PROXY=false and canonical HTTP origin. The qa profile requires HTTPS; reliable HTTPS validation in the current Next.js route handlers was not established even with trust proxy enabled. Document this limitation in Phase 10; no security architecture change approved.
- GitHub Actions workflow .github/workflows/ci.yml (ShopHub CI): push/pull_request on master and manual dispatch, ubuntu-24.04, Node 24.17.0, SHA-pinned actions, contents: read, concurrency cancellation, isolated per-job runtime data and credentials, explicit lifecycle and always-run cleanup. Quality & Build gates SUT Lifecycle Smoke and Container Validation, which run in parallel. No external secrets, registry publication, deployment or sensitive artifact uploads. Cleanup is best-effort where applicable; absence of residual resources was not independently checked in CI.
- CI Run #1 (52157029056) failed in ESLint report processing because npm output contaminated JSON; downstream jobs were skipped. An initial silent-flag correction failed locally; the verified command npm --silent run lint -- --format json corrected the workflow. No SUT change was required. CI Run #2 (52158752981) succeeded on commit 97761f3: total 4m16s, Quality & Build 1m55s, SUT Lifecycle Smoke 1m10s, Container Validation 2m13s. Clean install, lint report processing, production audit gate, TypeScript, build, standalone lifecycle/health/catalog/storefront HTTP smoke and container lifecycle/non-root/health/SIGTERM checks passed. Storefront CI smoke is HTTP-based, not browser interaction coverage. Legacy full regression suite remains outside CI; no claim of full regression success.
- ESLint findings remain non-blocking under the approved policy; execution/report failures remain blocking. Local JSON verification measured 77 errors and 5 warnings; exact CI diagnostic counts were not collected. This is not a lint PASS. Node 20 action deprecation warnings were observed; GitHub forced Node 24 execution. Action upgrades are not required for current closure.
- Full npm audit: 17 reported vulnerable packages (13 Moderate, 4 High, 0 Critical); High findings are transitive brace-expansion, flatted, minimatch and picomatch. Production npm audit: valid report, 0 vulnerabilities at all severities; blocking High/Critical gate passed. Development dependency risk remains accepted for current controlled scope, not resolved. No forced audit fix or drizzle-kit downgrade. No full Docker image security scan; review before eventual publication.
- Git integration: ec353cf (standalone runtime and operational packaging), 0c18b97 (Docker runtime and graceful shutdown), e73d1db (GitHub Actions workflow), 97761f3 (ESLint JSON output correction) pushed to origin/master. Final git status confirmed synchronized master and clean working tree before roadmap publication. Local Docker validation containers and volumes removed; local image retained. No known functional blocker remains within the approved Phase 09 scope.

### Working agreement
ChatGPT acts as architect and reviewer; Codex implements approved work in the local repository; the user validates locally. Proceed one step at a time: analyze, propose, approve, implement, validate. No unapproved changes, speculative refactoring, dependencies or test execution by Codex. Codex may perform explicitly authorized technical validations; ChatGPT may prepare roadmap updates directly. Every Codex prompt authorizing file changes must include an explicit mandatory deliverables section requiring complete diffs of all modified and new files (including untracked files), directly in the final response in diff code blocks, plus deviations and blockers. Summaries, links and completion confirmations are not substitutes; the final prompt instruction must reiterate the complete-diff requirement. Communication and Codex prompts in Spanish; repository code, names, comments and documentation in English. Use session names in the format `ShopHub QA Playground XX.XX Topic`; renew ChatGPT and Codex sessions independently only when justified by scope, complexity or accumulated context. Prefer user-executed routine Git operations. Close each phase with an updated roadmap and a self-contained continuity prompt.

### Next action
Publish Roadmap v2.3 in the repository and ChatGPT project sources to complete formal Phase 09 closure. Phase 10 — Documentation is NEXT after user approval. Begin by reviewing the existing documentation and approved deliverables (SRS, adapted STD, setup, architecture, API, data lifecycle, local/Docker/CI usage and known limitations), then propose a proportionate documentation plan. Preserve the distinction between validated behavior and accepted limitations, including the external QA configuration contract, HTTPS limitation, lint findings, development dependency risks and legacy regression coverage. Architecture Baseline v1.2 and Repository Layer Approved Design v1.1 remain current. No implementation is authorized by this roadmap alone.
