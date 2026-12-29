# ShopHub

ShopHub is a full-stack ecommerce application built as a stable, reproducible, and controllable System Under Test (SUT) for professional QA and QA Automation training.

It is an application to test, not an automation framework and not a commercial production platform. Independent UI, API, and other automation projects should remain separate from this repository.

## 1. Project Overview

ShopHub provides a realistic ecommerce surface for QA engineers, QA automation engineers, developers, and technical reviewers. The application exposes a storefront, REST API, database lifecycle, security controls, and operational behavior that can be exercised by external test projects.

In this project, “System Under Test” means the ShopHub application itself: its UI, API, business rules, persistence, authentication, authorization, and runtime behavior. Test frameworks consume ShopHub from outside the application boundary.

The project favors simple architecture, deterministic data, explicit lifecycle commands, and repeatable environments. It is designed for training and controlled evaluation rather than real financial transactions or production commerce.

## 2. Key Features

### Guest

- Browse the product catalog and product details.
- Discover products through the storefront.
- Register as a customer.
- Add products to a shopping cart and begin checkout.

### Registered Customer

- Sign in and use an authenticated shopping session.
- Manage a cart and submit an order through checkout.
- Use simulated payment processing.
- Review customer-facing order information.

### Administrator

- Sign in through the administrator account configured for the instance.
- Manage users and role-based access.
- Manage products and categories.
- Manage inventory and product availability.
- Review and manage orders.

Payments are simulated. ShopHub does not connect to a payment provider and does not perform real financial transactions.

## 3. Technology Stack

| Technology | Role in ShopHub |
| --- | --- |
| Node.js 24.x | Server-side JavaScript runtime required by the project |
| Next.js 16.4.6 | App Router application and server runtime |
| React 19.2.0 | User interface components |
| TypeScript | Static typing for application code |
| Next.js Route Handlers | REST API and operational HTTP endpoints |
| SQLite | Persistent relational database for each ShopHub instance |
| Drizzle ORM 0.45.4 | Database schema and SQL access layer |
| better-sqlite3 13.1.1 | Synchronous SQLite driver used by the server |
| Argon2 0.45.2 | Password hashing and authentication security |
| OpenAPI and Swagger UI | API contract and interactive API reference |
| Docker | Reproducible standalone Linux container image |
| GitHub Actions | Quality, build, lifecycle-smoke, and container validation |

The versions above are the versions declared by the current repository configuration. The Docker image additionally pins its Node.js base image to `node:24.17.0-slim` by digest.

## 4. Architecture Overview

ShopHub is a modular monolith. One application contains the presentation, API, business, repository, and persistence boundaries while keeping their responsibilities separate.

```text
Browser or external QA client
            |
Presentation layer / REST Route Handlers
            |
Services: business rules, authorization, transaction orchestration
            |
Repositories: synchronous, server-only, transaction-aware data access
            |
SQLite database for the selected environment and instance
```

- The presentation layer renders the storefront and administrator views.
- The REST API layer exposes `/api/v1` and operational endpoints.
- The service layer owns business rules, authorization decisions, and transaction orchestration.
- The repository layer provides server-side SQLite access.
- Authentication and authorization are enforced on the server.
- External QA projects consume the running SUT; they are not part of the ShopHub runtime.

For the detailed module boundaries, security model, and data flow, see [ShopHub Architecture](docs/ShopHub_Architecture.md).

## 5. Quick Start

The commands below use Windows Command Prompt (`cmd.exe`) and assume that each command is run from the repository root unless stated otherwise. This procedure creates a new local development instance with the deterministic ShopHub baseline.

### Step 1 — Check prerequisites

Install Git, Node.js 24.x, and npm. Docker is optional for local development; it is covered separately in the Docker section.

Check that the tools are available:

```cmd
git --version
node --version
npm --version
```

ShopHub includes native Node.js dependencies such as `better-sqlite3`. Most Windows installations can use a compatible prebuilt package. If npm must compile a native dependency during installation, you may need compatible Python, MSVC C++ build tools, and a Windows SDK. Visual Studio Installer provides the **Desktop development with C++** workload; Visual Studio is not required as an IDE and does not need to be running when ShopHub executes. If native compilation fails, consult the [Operations Guide](docs/ShopHub_Operations_Guide.md) troubleshooting section.

### Step 2 — Clone the repository

Run these commands in the directory where you keep projects:

```cmd
git clone https://github.com/meirneh/nextjs-qa-test.git shophub
cd shophub
```

All remaining local commands in this guide run from the new `shophub` repository directory.

### Step 3 — Install dependencies

Install exactly the dependency versions recorded in the lockfile:

```cmd
npm ci
```

This is the normal clean-install procedure for this repository. Do not replace it with an ordinary `npm install` as part of the documented setup flow.

### Step 4 — Create the environment configuration

Create the local environment file from the committed template:

```cmd
copy .env.example .env
notepad .env
```

In `.env`, set the values needed for a local development instance. Keep the generated key and chosen password private, and never commit `.env`:

```dotenv
SHOPHUB_ENV=development
SHOPHUB_INSTANCE_ID=default
SHOPHUB_APP_ORIGIN=http://dev-default.localhost:3000
SHOPHUB_AUTH_MASTER_KEY=<generated-value>
SHOPHUB_SEED_ADMIN_EMAIL=admin@shophub.local
SHOPHUB_SEED_ADMIN_PASSWORD=<your-15-to-128-character-password>
```

Generate the master key from the repository root with Node.js:

```cmd
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Copy the single Base64 value printed by that command into `SHOPHUB_AUTH_MASTER_KEY`. It represents exactly 32 random bytes and must remain private.

Choose an administrator password that is 15–128 Unicode characters and no more than 512 UTF-8 bytes. The administrator will sign in with the email and password that you place in `.env`; this README does not provide a reusable credential.

`SHOPHUB_APP_ORIGIN` is the canonical origin. Use `http://dev-default.localhost:3000` exactly when accessing this instance. Normally, Windows resolves the `.localhost` hostname without any hosts-file change. If `dev-default.localhost` does not resolve correctly, add a local hosts entry:

1. Open Notepad as administrator.
2. Open `C:\Windows\System32\drivers\etc\hosts`.
3. If the file is not visible in the open dialog, select **All Files**.
4. Add this line if it is not already present:

   ```text
   127.0.0.1 dev-default.localhost
   ```

5. Save the existing `hosts` file without adding a `.txt` extension.

This is a conditional resolution step, not a required installation change. Do not remove or replace other hosts entries, and do not silently substitute `http://localhost:3000`, because host validation uses the configured canonical origin.

### Step 5 — Initialize the database

ShopHub does not distribute a prebuilt database, and application startup does not initialize a database automatically. With the application stopped, run the following commands in this exact order for a new instance:

```cmd
npm run db:migrate
npm run db:security:init
npm run db:seed
npm run db:verify
```

The commands perform these roles:

1. `db:migrate` creates or updates the database schema.
2. `db:security:init` creates the instance security material using the configured master key.
3. `db:seed` creates the deterministic application baseline and the configured administrator.
4. `db:verify` performs database readiness checks, SQLite integrity checks, and foreign-key checks. It does not independently compare every business row with the complete baseline inventory.

The new-instance baseline contains:

- One active administrator.
- Three categories.
- Twelve products.
- The approved initial inventory, including products that are intentionally out of stock.
- No customer accounts, carts, orders, payments, or sessions.

Wait for each command to finish successfully before running the next one. Do not repeat this full initialization sequence indiscriminately against an instance that already contains data; use the lifecycle procedures in the [Operations Guide](docs/ShopHub_Operations_Guide.md) when you need to verify, reset, recover, or restore an existing instance.

### Step 6 — Start the application

Start the development server from the repository root:

```cmd
npm run dev
```

The command keeps that terminal occupied while ShopHub is running. Leave it open. Use a second Command Prompt window for checks or other commands, and run those commands from the repository root when they require the project files.

### Step 7 — Verify that ShopHub is ready

Open the storefront in a browser:

```text
http://dev-default.localhost:3000
```

Check readiness at:

```text
http://dev-default.localhost:3000/api/health
```

When the application is ready, the endpoint returns HTTP `200` with status `UP`. HTTP `503` with status `NOT_READY` means readiness is incomplete or the process is draining. HTTP `503` with status `DOWN` means the database cannot be accessed. Request-security failures can produce their corresponding error responses.

To access administrator functionality, use the configured email and password at the application’s login flow. The credentials are the values you entered in `SHOPHUB_SEED_ADMIN_EMAIL` and `SHOPHUB_SEED_ADMIN_PASSWORD`, not fixed credentials from this README. See the [User Guide](docs/ShopHub_User_Guide.md) for complete storefront and administrator workflows.

### Step 8 — Stop and restart the application

Return to the terminal running `npm run dev` and press `Ctrl+C` to stop the server.

Start it again with:

```cmd
npm run dev
```

An ordinary application restart preserves the database and does not require the full initialization sequence again. Baseline restoration, reset, and recovery are separate lifecycle operations; see the [Operations Guide](docs/ShopHub_Operations_Guide.md) before using them.

<a id="step-9-restore-shophub-to-its-initial-state"></a>

### Step 9 — Restore ShopHub to its initial state

Step 9 is optional. Use it later whenever you need to return the instance to its initial functional baseline, especially after manual testing, automated testing, creating customer accounts, creating carts or orders, modifying products, categories, or inventory, or any other activity after which a clean state is required.

Baseline restoration is destructive. It replaces the active functional state of the instance and retires the previous security generation. Data created or modified during use will not remain in the active functional state after restoration. The operation retains historical data and evidence through the implemented quarantine and recovery mechanism; it is not equivalent to physically and irreversibly erasing every historical byte.

#### 1. Stop ShopHub

In the terminal running `npm run dev`, press `Ctrl+C` and wait for the process to finish. Make sure no other process is using the target instance.

#### 2. Restore the baseline

From Windows Command Prompt, at the repository root, run:

```cmd
npm run db:restore-baseline
```

The command asks for interactive confirmation. For the `default` instance configured in this Quick Start, type exactly:

```text
db:restore-baseline default
```

Enter that phrase when the command asks for confirmation; it is not a separate Windows command. If you use another instance, enter the exact confirmation phrase requested for that instance. Wait for the restoration to finish successfully before continuing.

#### 3. Verify the restored database

Run:

```cmd
npm run db:verify
```

This command performs readiness checks, SQLite integrity checks, and foreign-key checks. It does not recreate the database or exhaustively assert every functional baseline row. After a successful restoration, the expected functional baseline is:

- One active administrator.
- Three categories: Electronics, Furniture, and Sports.
- Twelve products.
- Ten products with inventory quantity 20.
- Two products with inventory quantity 0.
- No customer accounts.
- No carts or cart items.
- No orders or order items.
- No payments.
- No sessions.

If restoration or verification fails, do not continue automatically with startup. Consult the [Operations Guide](docs/ShopHub_Operations_Guide.md) for diagnosis and recovery. Do not manually delete the database, maintenance markers, quarantine data, or operational evidence.

#### 4. Start ShopHub again

```cmd
npm run dev
```

#### 5. Verify that ShopHub is ready

Open:

```text
http://dev-default.localhost:3000
```

Check:

```text
http://dev-default.localhost:3000/api/health
```

The expected ready result is HTTP `200` with status `UP`. You can then use ShopHub with its restored functional baseline. The administrator can sign in with the seed credentials configured for the instance.

## 6. Application & API Access

For the default local instance, the canonical origin is `http://dev-default.localhost:3000`.

| Resource | Purpose | URL |
| --- | --- | --- |
| Storefront | Browser-based ecommerce application | `http://dev-default.localhost:3000` |
| REST API base | Versioned API consumed by clients and QA tools | `http://dev-default.localhost:3000/api/v1` |
| OpenAPI JSON | Machine-readable API contract | `http://dev-default.localhost:3000/api/openapi` |
| Swagger UI | Interactive human-readable API reference | `http://dev-default.localhost:3000/api-docs` |
| Health/readiness | Runtime and database readiness signal | `http://dev-default.localhost:3000/api/health` |

The REST API is the set of HTTP operations used by clients. OpenAPI JSON describes those operations in a machine-readable format. Swagger UI displays that contract as browsable documentation. The health endpoint is operational: it tells you whether the running SUT is ready, not whether a business scenario has passed.

## 7. Database Lifecycle

Each environment and instance has a persistent SQLite database under its ShopHub data directory. For the default development instance, the default data location is `.shophub/instances/development/default`, with the database under its `database` subdirectory.

ShopHub uses an explicit lifecycle:

- A new instance is migrated, security-initialized, seeded, and verified.
- An ordinary application restart reuses the existing database and preserves data.
- `db:verify` checks the current instance without recreating it, using readiness, SQLite integrity, and foreign-key checks.
- Baseline restoration is a destructive, interactive operation that returns an instance to a controlled baseline.

Baseline restoration replaces the active functional state with the deterministic initial baseline, retires the previous security generation, and removes active sessions and guest carts as part of the replacement. It is destructive to current application state but is not physical irreversible erasure of all retained historical data. The complete, user-facing procedure is [Step 9 in Quick Start](#step-9-restore-shophub-to-its-initial-state).

Database reset is a separate destructive operation. It creates an empty migrated database in `REQUIRED` state and does not produce a `READY` baseline by itself; security initialization, seeding, and verification are required afterward. Database verification checks the current instance without recreating it, using readiness, SQLite integrity, and foreign-key checks.

Never delete the SQLite database, maintenance files, or operational evidence manually. If maintenance does not finish cleanly, use the recovery procedure in the [Operations Guide](docs/ShopHub_Operations_Guide.md). That guide also documents reset, backup, restore, cleanup, and multi-instance details.

## 8. Docker

Docker packages ShopHub as a standalone Linux container. The image runs as a non-root user, listens on port `3000`, and uses `/var/lib/shophub` as the container data location. A named persistent volume is needed when database state must survive container recreation.

Container startup does not replace the database lifecycle. A new volume still requires explicit migration, security initialization, seeding, and verification before the application is used. The container must also receive a canonical `SHOPHUB_APP_ORIGIN` that matches the hostname used by clients and health checks.

Docker is therefore useful for reproducible SUT environments, but a complete run requires image construction, environment and secret configuration, a persistent volume, explicit initialization, readiness checking, and controlled shutdown. Do not infer a complete deployment procedure from a shortened command snippet; follow the full [Operations Guide Docker procedure](docs/ShopHub_Operations_Guide.md) for the required order and preconditions. ShopHub does not introduce Docker Compose.

## 9. CI/CD

The repository workflow is a validation pipeline, not an automatic deployment pipeline. It runs on pushes to `master`, pull requests targeting `master`, and manual `workflow_dispatch` runs.

The workflow contains three areas:

- **Quality and build validation:** installs the lockfile dependencies, runs TypeScript checking and the production build, reports ESLint findings, and performs dependency-audit checks. ESLint findings are reported without making individual findings the blocking condition, but ESLint execution or report failures are blocking. Production dependency audits block on high or critical vulnerabilities; the full audit is informational.
- **Standalone SUT lifecycle smoke:** builds the application, creates an isolated CI environment, runs migration, security initialization, seeding, and verification, starts the standalone server, and checks readiness, product availability, and the storefront over HTTP.
- **Container validation:** builds the Docker image, initializes an isolated volume, checks the non-root runtime identity and readiness, verifies the container lifecycle, and cleans up.

Jobs are isolated and include cleanup. The workflow does not run a browser automation suite, publish an image to a registry, or deploy ShopHub automatically. Historical findings and audit counts are documented as historical evidence in [Known Limitations](docs/ShopHub_Known_Limitations.md), not as current pass claims.

## 10. External QA Integration

Independent QA projects can consume ShopHub through the browser, REST API, and authorized database inspection.

For a default local instance, a consumer-side QA configuration can use:

```text
SHOPHUB_SUT_BASE_URL=http://dev-default.localhost:3000
SHOPHUB_API_BASE_URL=http://dev-default.localhost:3000/api/v1
SHOPHUB_DB_PATH=<SHOPHUB_DATA_DIR>\database\shophub.sqlite
SHOPHUB_ADMIN_EMAIL=<configured-admin-email>
SHOPHUB_ADMIN_PASSWORD=<configured-admin-password>
```

These are integration variables for an external QA project. They are not additional ShopHub runtime variables. The admin email and password are the credentials configured for the selected instance; do not copy secrets into source control.

An external project should:

1. Use an isolated ShopHub instance for independent runs.
2. Check `/api/health` before starting scenarios.
3. Use the REST API or storefront according to the test objective.
4. Control test data through the supported lifecycle and application interfaces.
5. Restore the approved baseline explicitly when a clean state is required.

ShopHub does not implement or prescribe an automation framework. Direct external SQLite access is available only as an authorized inspection concept and is not completely validated as a general-purpose integration contract.

## 11. Documentation

- [Software Requirements Specification](docs/ShopHub_SRS.md) — functional and non-functional requirements.
- [User Guide](docs/ShopHub_User_Guide.md) — storefront, customer, checkout, and administrator workflows.
- [Architecture](docs/ShopHub_Architecture.md) — technical boundaries, data flow, and security architecture.
- [Operations Guide](docs/ShopHub_Operations_Guide.md) — local, Docker, lifecycle, recovery, and operational procedures.
- [Known Limitations](docs/ShopHub_Known_Limitations.md) — accepted limitations, evidence boundaries, and validation caveats.
- [OpenAPI contract](docs/openapi/openapi.json) — the versioned REST API description.

Start with this README for setup, then use the specialized document that matches the task you are performing.

## 12. Known Limitations

ShopHub is intentionally a QA playground, so it has known and accepted limitations around coverage, integrations, transport assumptions, and operational evidence. It should not be treated as a production ecommerce platform or as a complete browser-regression environment.

See [ShopHub Known Limitations](docs/ShopHub_Known_Limitations.md) for the current documented inventory and the distinction between application limitations, validation limitations, and historical evidence.
