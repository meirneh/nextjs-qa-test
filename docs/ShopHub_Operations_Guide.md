# ShopHub Operations Guide

## 1. Purpose & Scope

This guide explains how to install, configure, initialize, run, maintain, restore, and consume ShopHub as a controlled and reproducible ecommerce System Under Test (SUT).

It is intended for developers and QA Engineers who operate a local, Docker, or CI instance. The guide describes the current repository implementation and its explicit lifecycle commands; application startup does not initialize or repair a database automatically.

ShopHub supports these operational environments:

- Local Node.js development and standalone production execution.
- A Linux Docker container with a persistent data volume.
- The repository GitHub Actions workflow on `ubuntu-24.04`.

The [README](../README.md) provides the project overview and user-facing orientation. The [User Guide](ShopHub_User_Guide.md) describes application behavior for end users. The [Architecture](ShopHub_Architecture.md) document describes design and boundaries. This guide focuses on operating the SUT and does not define an external QA automation framework.

## 2. System Requirements

### Declared versions

| Requirement | Repository evidence | Operational use |
| --- | --- | --- |
| Node.js | `package.json` declares `24.x`; Docker and CI use `24.17.0` | Use Node.js 24 for local commands. |
| npm | `package-lock.json` is committed; CI uses `npm ci` | Use the npm version bundled with the selected Node.js 24 installation unless your environment requires a compatible npm release. |
| Git | Required to clone the repository and select a revision | No Git version is declared by the repository. |
| Docker | Dockerfile targets a pinned `node:24.17.0-slim` image | Required only for container operations. |
| Operating system | No local OS support matrix is declared | Windows Command Prompt syntax is used below. CI and the container runtime are Linux-based. |

Installation-time and runtime requirements are different. Running ShopHub requires Node.js 24, npm, the configured environment, and an initialized database. The native build tools described below are only needed when dependency installation cannot use a compatible prebuilt binary. ShopHub uses native modules, notably `better-sqlite3` and `argon2`; when npm falls back to `node-gyp` compilation on Windows, provide a compatible Python installation, MSVC Build Tools for x64/x86, and a Windows SDK. Visual Studio Installer provides these components through the **Desktop development with C++** workload. Visual Studio is not required as an IDE and does not need to be running when ShopHub executes. The Docker build installs `python3`, `make`, and `g++` for Linux dependency compilation.

For local operation, use a canonical application origin such as:

```text
http://dev-default.localhost:3000
```

The origin must be HTTP or HTTPS with no credentials, path, query, fragment, or trailing slash. The hostname used by the browser, API client, and `Host` header must match the configured origin. `*.localhost` normally resolves to loopback; if the local environment does not resolve the selected name, add the chosen hostname to the operating system hosts configuration before starting the application.

The current CI and Docker workflows use HTTP canonical origins. The configuration accepts HTTPS origins, but the current request-security implementation may return `503 SERVICE_UNAVAILABLE` when reliable HTTPS transport validation is unavailable at the route-handler boundary. No local HTTPS certificate workflow is provided by this repository.

## 3. Installation & Configuration

### Install the repository

The following commands are compatible with Windows Command Prompt.

```cmd
git clone https://github.com/meirneh/nextjs-qa-test.git shophub
cd shophub
copy .env.example .env
npm ci
```

`npm ci` installs the lockfile-defined dependency tree and is the reproducible installation command used by CI. `npm install` is not required for the documented operating procedure.

### Configure the local environment

Edit `.env` and set the required values. The `.env.example` file is the authoritative example; it is not itself the runtime configuration.

Required for runtime and database operations:

```dotenv
SHOPHUB_ENV=development
SHOPHUB_INSTANCE_ID=default
SHOPHUB_APP_ORIGIN=http://dev-default.localhost:3000
SHOPHUB_AUTH_MASTER_KEY=<private-44-character-padded-base64-key>
```

Required for the initial seed and baseline restoration:

```dotenv
SHOPHUB_SEED_ADMIN_PASSWORD=<operator-selected-password-of-15-to-128-characters>
```

The administrator email is optional and defaults to `admin@shophub.local`:

```dotenv
SHOPHUB_SEED_ADMIN_EMAIL=admin@shophub.local
```

Generate a suitable master key locally and copy the result into `.env`; do not commit the key or place it in documentation:

```cmd
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

The master key must be canonical padded Base64 encoding of exactly 32 bytes. The seed password must satisfy the repository password policy and is never printed by the lifecycle scripts.

Optional configuration includes `PORT` (default `3000`), `SHOPHUB_DATA_DIR`, `SHOPHUB_TRUST_PROXY` (default `false`), `SHOPHUB_TRUSTED_PROXY_IPS` when proxy trust is enabled, `SHOPHUB_LOG_LEVEL` (default `info`), `SHOPHUB_SQLITE_BUSY_TIMEOUT_MS` (default `5000`), and `SHOPHUB_SECURITY_PROFILE` (`standard` by default). `qa-short-lived` is permitted only for `qa` or `ci`, not `development`.

If `SHOPHUB_DATA_DIR` is absent, the instance data directory is:

```text
.shophub/instances/<SHOPHUB_ENV>/<SHOPHUB_INSTANCE_ID>
```

An explicit `SHOPHUB_DATA_DIR` may be relative to the repository or an absolute path valid for the host operating system. It must not be empty, a UNC path, or a Windows device path.

Configuration only tells ShopHub where and how to operate. It does not create the database, initialize security, or insert the functional baseline. Those are explicit operations described below.

## 4. Database Initialization

ShopHub does not distribute a prebuilt database. A clean instance must be initialized in this order, with the application stopped:

```cmd
npm run db:migrate
npm run db:security:init
npm run db:seed
npm run db:verify
```

The commands load the configured environment from `.env` and operate on the configured instance:

1. `db:migrate` creates or recognizes the instance database, applies the official migrations, and establishes technical system identity. It requires exclusive offline access.
2. `db:security:init` creates the initial authenticated security generation and stores security metadata. It requires the master key and empty domain tables.
3. `db:seed` inserts the deterministic functional baseline using the configured administrator email and password. It requires initialized security and an empty domain state. If the exact baseline already exists, it verifies the supplied password and performs no changes.
4. `db:verify` performs readiness checks plus SQLite integrity and foreign-key checks.

The expected READY baseline is:

| Data | Expected baseline |
| --- | --- |
| Administrators | One active `ADMIN` user |
| Categories | Three: Electronics, Furniture, Sports |
| Products | Twelve |
| Inventory | Baseline quantities from the repository; ten products have quantity 20 and two products have quantity 0 |
| Customer accounts | None |
| Carts and cart items | None |
| Orders and order items | None |
| Payments | None |
| Sessions | None |

The startup preload does not run these commands. It acquires operational protection and checks readiness; if the database is not READY, application startup is blocked.

## 5. Local Execution

### Development mode

After the initialization sequence succeeds:

```cmd
npm run dev
```

Open the application at the configured origin, for example `http://dev-default.localhost:3000`. Development mode uses the Next.js Webpack development server and the runtime preload. Press `Ctrl+C` to send `SIGINT` and begin graceful shutdown.

### Production mode

Build the standalone application and compiled operational CLI before starting production:

```cmd
npm run build
npm start
```

`npm run build` performs the Next.js production build, compiles the operational scripts, and assembles the standalone runtime. `npm start` starts the standalone server with the compiled runtime preload. The same initialized, READY database is required before startup.

### Operational endpoints

For a configured origin `http://dev-default.localhost:3000`:

| Purpose | URL |
| --- | --- |
| Application | `http://dev-default.localhost:3000/` |
| REST API base | `http://dev-default.localhost:3000/api/v1` |
| OpenAPI JSON | `http://dev-default.localhost:3000/api/openapi` |
| Swagger UI | `http://dev-default.localhost:3000/api-docs` |
| Health/readiness | `http://dev-default.localhost:3000/api/health` |

The health route is a no-store readiness endpoint. It returns HTTP `200` with `{ "status": "UP" }` only when configuration, paths, migration history, schema, system identity, security generation, READY metadata, and an active administrator pass the checks. It returns HTTP `503` with `NOT_READY` when initialization is incomplete or the process is draining, and HTTP `503` with `DOWN` when the database cannot be accessed. Request-security failures can return their corresponding error response.

The runtime responds to `SIGTERM` and `SIGINT` by entering a draining state. Health becomes `NOT_READY` during draining and the preload enforces an 8-second bounded shutdown timeout. Restarting the process does not reset or re-seed the database; it reuses the same configured instance after readiness succeeds.

## 6. Data Management & Baseline Restoration

### Persistent data

The configured instance data directory contains the operational bundle. The SQLite database is:

```text
<SHOPHUB_DATA_DIR>/database/shophub.sqlite
```

The bundle also contains SQLite sidecars, system state, security-generation metadata, operational locks, maintenance state, staging data, and backups where those operations have been used. Keep the complete bundle together on the same filesystem.

Stopping and restarting ShopHub preserves the database. Resetting or restoring the baseline is a separate destructive operation.

### Restore the controlled baseline

`db:restore-baseline` builds and validates a fresh migrated database, installs the configured deterministic baseline, rotates the security generation, and replaces the active database through the existing maintenance, quarantine, and recovery mechanism.

Baseline restoration is destructive to the active functional state. It replaces active data, retires the previous security generation, and removes active sessions and guest carts as part of the replacement. Before starting, stop the application and ensure no other process is using the instance.

Then run:

```cmd
npm run db:restore-baseline
npm run db:verify
```

The restore command requires interactive confirmation. Type the exact confirmation requested by the command, which has the form:

```text
db:restore-baseline <SHOPHUB_INSTANCE_ID>
```

The previous database and operational evidence are retained in quarantine by the implemented replacement mechanism; this is recovery evidence, not a guarantee that every historical byte is physically or irreversibly erased.

If restoration fails after maintenance state is created, startup remains blocked until the maintenance state is handled. The implemented recovery command is:

```cmd
npm run db:recover
```

Recovery preserves operational evidence. The `--use-previous --confirm-operation=<operation-id>` form is available only when the operator has the required operation identifier and intentionally selects the previous database; it still creates a new security generation.

`db:reset` is a separate destructive operation that produces an empty migrated database in `REQUIRED` state. It does not produce a READY baseline by itself; the operator must run `db:security:init`, `db:seed`, and `db:verify` afterward.

## 7. Docker Operations

The Dockerfile builds a standalone Next.js runtime on pinned Node.js 24.17.0 Debian slim images. The production image runs as non-root user and group ID `10001`, exposes port `3000`, stores the complete instance bundle under `/var/lib/shophub`, and includes the compiled operational CLI and migrations. The image does not initialize a database at startup.

### Build the image

Run this on the host from the repository root:

```cmd
docker build --tag shophub:local .
docker volume create shophub-data
```

Create a private Docker environment file outside source control, for example `shophub.docker.env`, with values consistent across every command below:

```dotenv
SHOPHUB_ENV=ci
NODE_ENV=production
SHOPHUB_SECURITY_PROFILE=standard
SHOPHUB_TRUST_PROXY=false
SHOPHUB_APP_ORIGIN=http://docker-default.localhost:3000
SHOPHUB_INSTANCE_ID=docker-default
SHOPHUB_DATA_DIR=/var/lib/shophub
SHOPHUB_AUTH_MASTER_KEY=<private-44-character-padded-base64-key>
SHOPHUB_SEED_ADMIN_EMAIL=admin@shophub.local
SHOPHUB_SEED_ADMIN_PASSWORD=<operator-selected-password-of-15-to-128-characters>
PORT=3000
```

The image build does not read this file. The lifecycle and application containers do.

### Initialize the mounted volume

Run each initialization command as a one-off container against the same named volume:

```cmd
docker run --rm --mount source=shophub-data,target=/var/lib/shophub --env-file shophub.docker.env shophub:local node operational/scripts/database/migrate.js
docker run --rm --mount source=shophub-data,target=/var/lib/shophub --env-file shophub.docker.env shophub:local node operational/scripts/database/security-init.js
docker run --rm --mount source=shophub-data,target=/var/lib/shophub --env-file shophub.docker.env shophub:local node operational/scripts/database/seed.js
docker run --rm --mount source=shophub-data,target=/var/lib/shophub --env-file shophub.docker.env shophub:local node operational/scripts/database/verify.js
```

The order is the same as local operation. These commands are run inside Linux containers; `SHOPHUB_DATA_DIR=/var/lib/shophub` is the container path, not a Windows host path.

### Start, inspect, stop, and restart

Start the application with the same volume and environment file:

```cmd
docker run --detach --name shophub-local --publish 127.0.0.1:3000:3000 --mount source=shophub-data,target=/var/lib/shophub --env-file shophub.docker.env shophub:local
```

The image healthcheck probes `/api/health` with the configured canonical host. From the host, use the same hostname configured in `SHOPHUB_APP_ORIGIN`:

```cmd
curl.exe --header "Host: docker-default.localhost" http://127.0.0.1:3000/api/health
curl.exe --header "Host: docker-default.localhost" http://127.0.0.1:3000/api/v1/products
docker inspect --format "{{.State.Health.Status}}" shophub-local
```

Stop and restart without deleting the volume:

```cmd
docker stop --signal=SIGTERM --time=15 shophub-local
docker start shophub-local
```

The named volume preserves the database across container stop, start, and recreation. Do not run `docker volume rm shophub-data` unless permanent deletion of that instance is explicitly intended.

### Restore the baseline in Docker

`db:restore-baseline` destructively replaces the active functional state stored in the named volume. It retires the previous security generation and removes active sessions and guest carts. Stop the application container before the operation. Run the operational CLI interactively so its confirmation prompt can be answered:

```cmd
docker stop --signal=SIGTERM --time=15 shophub-local
docker run --rm -it --mount source=shophub-data,target=/var/lib/shophub --env-file shophub.docker.env shophub:local node operational/scripts/database/restore-baseline.js
docker run --rm --mount source=shophub-data,target=/var/lib/shophub --env-file shophub.docker.env shophub:local node operational/scripts/database/verify.js
docker start shophub-local
```

When prompted, type `db:restore-baseline docker-default` exactly. The local `--yes` bypass is not available for ordinary Docker use: the implementation accepts `--yes` only for an isolated GitHub Actions job with the required `RUNNER_TEMP` safety conditions. The volume is not deleted by baseline restoration; the operation uses the implemented staging, quarantine, and recovery process.

## 8. CI/CD Workflow

The workflow is `.github/workflows/ci.yml`. It runs on:

- Pushes to `master`.
- Pull requests targeting `master`.
- Manual `workflow_dispatch`.

The workflow uses `ubuntu-24.04`, Node.js `24.17.0`, SHA-pinned GitHub Actions, `contents: read`, and concurrency cancellation for obsolete runs. It does not deploy, publish an image, use a registry, or upload sensitive runtime state.

### Jobs

| Job | Dependency | Purpose |
| --- | --- | --- |
| `quality-build` | None | Runs `npm ci`, ESLint report processing, informational dependency audit, blocking production dependency audit for high/critical findings, TypeScript validation, and `npm run build`. |
| `sut-lifecycle-smoke` | `quality-build` | Builds the standalone runtime, creates an isolated CI configuration and database, runs migrate → security:init → seed → verify, starts the standalone server, checks health `UP`, checks 12 catalog products, checks the storefront response, and always cleans the process and temporary data. |
| `container-validation` | `quality-build` | Builds the image, creates an isolated named volume and credentials, initializes the volume through one-off containers, starts the application container, checks non-root UID `10001`, waits for a healthy container and HTTP health `UP`, sends `SIGTERM`, verifies exit code `143`, and cleans the container, volume, image, and temporary output. |

The lifecycle smoke and container validation jobs run in parallel after `quality-build`. Each uses an isolated `ci` instance, canonical loopback hostname, unique credentials, and cleanup in an `always()` step. The workflow validates HTTP and container lifecycle behavior; it does not run a browser automation suite or provide deployment automation.

## 9. External QA Integration

An independent QA project can consume a running ShopHub instance through its UI, REST API, or an explicitly authorized database inspection path. The external project remains separate from this repository and should not assume a particular automation framework.

Recommended consumer variables are:

```text
SHOPHUB_SUT_BASE_URL=http://dev-default.localhost:3000
SHOPHUB_API_BASE_URL=http://dev-default.localhost:3000/api/v1
SHOPHUB_DB_PATH=<configured-data-dir>\database\shophub.sqlite
SHOPHUB_ADMIN_EMAIL=admin@shophub.local
SHOPHUB_ADMIN_PASSWORD=<credential-supplied-outside-the-repository>
```

These are consumer integration variables, not additional ShopHub runtime variables. ShopHub itself uses `SHOPHUB_APP_ORIGIN`, `SHOPHUB_DATA_DIR`, `SHOPHUB_SEED_ADMIN_EMAIL`, and `SHOPHUB_SEED_ADMIN_PASSWORD` during configuration and lifecycle operations. A consumer should receive administrator credentials through its own secret mechanism and should not read `.env` casually.

Derive the database path from the configured data directory:

```text
SHOPHUB_DB_PATH = SHOPHUB_DATA_DIR/database/shophub.sqlite
```

On Windows, use the host's path separator; inside Docker, the corresponding path is `/var/lib/shophub/database/shophub.sqlite`. The REST API base is the SUT base URL followed by `/api/v1`. The OpenAPI contract is available at `/api/openapi`, and Swagger UI is available at `/api-docs`.

For isolation, use a distinct canonical hostname, port, instance ID, and data directory for each independent SUT instance. Initialize and verify the instance before tests, use `/api/health` for readiness, and restore the baseline only through an explicitly authorized destructive operation. Direct SQLite access is an optional, authorized database-testing integration; this repository does not grant an external consumer automatic access or claim that every external direct-access setup has been validated.

## 10. Troubleshooting

### Startup reports invalid configuration

Check that `SHOPHUB_ENV`, `SHOPHUB_INSTANCE_ID`, and `SHOPHUB_APP_ORIGIN` are present and valid. Runtime operations also require `SHOPHUB_AUTH_MASTER_KEY`; seed and baseline restoration require `SHOPHUB_SEED_ADMIN_PASSWORD`. Confirm that the origin has no trailing slash or path and that the instance ID uses lowercase letters, digits, and single internal hyphens.

### The browser or API client receives an origin/host security error

Use the exact hostname and port in `SHOPHUB_APP_ORIGIN` for the browser URL and API client. Do not substitute `localhost` for `dev-default.localhost` after configuring the latter. Ensure the hostname resolves to loopback and that requests reach the published or configured port.

### Application startup is blocked because the database is not ready

Startup intentionally does not repair an instance. First identify the instance state; do not run the complete initialization sequence against an existing instance without checking its preconditions.

- **New, uninitialized instance:** Run the complete sequence with the application stopped:

  ```cmd
  npm run db:migrate
  npm run db:security:init
  npm run db:seed
  npm run db:verify
  ```

- **Partially initialized instance:** Identify the last completed stage and continue only with the next operation whose preconditions are satisfied. Migration, security initialization, and seeding have different state and emptiness requirements; do not repeat the whole sequence indiscriminately.

- **Existing instance containing data:** Inspect the configured instance and its current lifecycle state before running initialization, restoration, or recovery. Do not automatically choose a destructive restoration for an instance that contains data.

- **Failed restoration with maintenance state:** Follow the recovery procedure in Section 6. Do not delete maintenance markers, operational evidence, or database files manually.

### Health returns `NOT_READY` or `DOWN`

`NOT_READY` indicates incomplete readiness or an active draining state; `DOWN` indicates that the database could not be accessed during readiness checks. Confirm the configured data directory, the SQLite database path, operational-directory permissions, and absence of an active maintenance marker. Run `npm run db:verify` with the application stopped when offline verification is required.

### Native dependency installation fails

The project depends on native `better-sqlite3` and `argon2` modules. A compatible prebuilt binary may allow `npm ci` to finish without a local compiler. If npm invokes `node-gyp`, Windows needs a compatible Python installation, MSVC Build Tools for x64/x86, and a Windows SDK.

Errors such as `Could not find any Visual Studio installation to use`, `missing any VC++ toolset`, or `missing any Windows SDK` indicate that the required native build components are not available to `node-gyp`. Resolve them as follows:

1. Open **Visual Studio Installer**.
2. Select **Modify** for a compatible existing Visual Studio installation. If no compatible installation exists, install compatible **Visual Studio Build Tools**.
3. Select the **Desktop development with C++** workload.
4. Confirm that **MSVC Build Tools for x64/x86** and a **Windows SDK** are selected.
5. Complete the installation.
6. Restart Windows if the installer requests or recommends it.
7. Open a new Windows Command Prompt in the ShopHub repository.
8. Run the clean installation again:

   ```cmd
   npm ci
   ```

The observed environment completed installation successfully after Visual Studio Community 2026 was modified with this workload and its required components. That version and edition are examples from the observed environment, not the only compatible choice. Do not install Visual Studio as an IDE solely to run ShopHub, and do not change Node.js, dependency, or lockfile versions to resolve this installation incident.

### Baseline restoration refuses to proceed

Stop the application and any other process using the instance. Run `npm run db:restore-baseline` from an interactive terminal and type the exact confirmation phrase requested by the command. If maintenance state already exists after a failed operation, do not delete the evidence manually; use `npm run db:recover` according to the recovery command's requirements.

### A Docker container starts but is not healthy

Confirm that the container uses the same `SHOPHUB_APP_ORIGIN`, `SHOPHUB_DATA_DIR=/var/lib/shophub`, environment file, and named volume for initialization and startup. Check `docker inspect --format "{{.State.Health.Status}}" shophub-local` and inspect the container state. The image does not initialize an empty volume automatically; run the four one-off initialization commands first.

## 11. Related Documentation

- [README](../README.md)
- [ShopHub SRS](ShopHub_SRS.md)
- [ShopHub User Guide](ShopHub_User_Guide.md)
- [ShopHub Architecture](ShopHub_Architecture.md)
- [OpenAPI contract](openapi/openapi.json)
- [ShopHub Known Limitations](ShopHub_Known_Limitations.md) — planned for Step 4.4; not created by this activity.
