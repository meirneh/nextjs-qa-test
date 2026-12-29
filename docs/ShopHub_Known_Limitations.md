# ShopHub Known Limitations

## 1. Purpose & Scope

This document records known and accepted limitations of the current ShopHub QA Playground. It is intended for developers and QA Engineers who use ShopHub as a controlled and reproducible System Under Test (SUT).

A limitation may describe an implemented architectural boundary, a capability intentionally outside the project scope, or a validation result that was partial or not conclusive. Documenting a limitation does not by itself demonstrate a functional defect or create a remediation commitment.

The following classifications are used throughout this document:

- **SUT limitation:** a real restriction of the implemented behavior, architecture, or operational capability.
- **Validation limitation:** behavior that exists or is designed but was only partially, historically, or non-exhaustively validated.
- **Environment / tool limitation:** a restriction caused by the execution environment, tooling, harness, or validation conditions rather than demonstrated SUT behavior.
- **Intentional scope exclusion:** a capability deliberately excluded from the approved ShopHub project scope.

Implemented behavior, validated behavior, and intentional exclusions are therefore kept separate. This document is not a bug report, technical-debt backlog, test report, or remediation plan.

## 2. Functional & Architectural Limitations

- **SUT limitation — single-application architecture:** ShopHub is a modular monolith with presentation, Route Handlers, HTTP/security handling, services, repositories, and SQLite persistence in one application. It is designed as a locally controlled QA playground rather than a horizontally distributed commercial platform.

- **SUT limitation — SQLite persistence:** The application uses a local SQLite database and inherits SQLite single-writer and local-filesystem characteristics. Concurrent writers and filesystem behavior are bounded by the configured SQLite connection and operational-lock model; this is not a substitute for a multi-node database service.

- **SUT limitation — simulated payments:** Checkout records the approved or rejected payment scenarios defined by the application. It does not integrate with a real payment processor, card network, settlement system, fraud service, or external payment gateway.

- **SUT limitation — local operational lifecycle:** Migration, security initialization, seeding, verification, reset, baseline restoration, backup, and recovery are explicit lifecycle operations. Destructive lifecycle operations require downtime and are not automatic application-startup behavior.

- **SUT limitation — generation-bound guest access:** Restoring a baseline rotates the security generation and invalidates active sessions and guest carts. Guest credentials and guest order access from the replaced state must not be treated as portable across a baseline replacement.

- **SUT limitation — operational bundle recovery boundary:** The replacement and recovery mechanisms preserve operational evidence and quarantine previous data, but the application cannot guarantee physical and irreversible erasure of every historical byte or detect every coherent rollback of the entire operational bundle without an external monotonic state.

These are properties of the approved SUT design and operating model, not requirements for a production ecommerce platform.

## 3. Security & Environment Limitations

- **Validation limitation — HTTPS transport validation:** The current Next.js Route Handler boundary does not fully establish reliable HTTPS transport validation. The runtime configuration accepts HTTPS origins, but request security can fail closed with `503 SERVICE_UNAVAILABLE` when reliable transport validation is unavailable. Phase 09 validated the canonical HTTP configuration used by Docker and CI; it did not establish a general HTTPS deployment workflow.

- **SUT limitation — canonical origin and hostname:** `SHOPHUB_APP_ORIGIN` is part of the request-security contract. The request `Host`, browser/API URL, configured origin, and port must agree. Substituting `localhost` for a configured canonical hostname can produce an origin or host rejection.

- **Environment / tool limitation — hostname resolution:** The repository configures the canonical hostname but does not configure every operating system's DNS or hosts resolution. Local browsers and external tools may require an operating-system hosts entry for a chosen `*.localhost` alias.

- **SUT limitation — trust-proxy boundary:** Trusted-proxy mode is intentionally rejected at the current HTTP boundary because the Route Handler cannot establish a trustworthy peer address from forwarded headers. The current CI and Docker workflows use `SHOPHUB_TRUST_PROXY=false`.

- **SUT limitation — profile availability:** The supported environment profiles are `development`, `qa`, and `ci`. The `qa-short-lived` security profile is permitted only in `qa` or `ci`; it is not an automatic development default. The current CI and Docker validation use the standard profile.

These restrictions are not recommendations to weaken origin, hostname, proxy, cookie, or security controls.

## 4. Validation Coverage Limitations

### Accessibility

Representative accessibility checks historically covered keyboard navigation, visible focus, visible form labels, keyboard button activation, and cart navigation. The evidence did not constitute an exhaustive accessibility audit, full assistive-technology coverage, or WCAG compliance certification. The SRS explicitly avoids claiming WCAG certification.

### Cross-browser validation

The historical legacy browser run reported **32/39** passing scenarios, with seven product-listing failures across browsers. A separate targeted Chromium product-listing rerun reported **9/9** passing scenarios with one worker and without code changes. These are separate historical executions with different scope; they must not be combined into a single coverage percentage or presented as a current repository measurement.

The 9/9 result does not establish exhaustive Firefox, WebKit, browser-version, timing, concurrency, or full regression coverage. The legacy suite is not certified fully green.

### Runtime lifecycle validation

The runtime implements a `RUNNING`/`DRAINING` state, `SIGTERM` and `SIGINT` handlers, an HTTP `503 NOT_READY` draining state, and an 8-second forced-shutdown timeout. Historical Phase 09 validation directly confirmed SIGTERM container shutdown, restart behavior, database persistence, and the expected container exit behavior.

The following were not directly observed in the accepted Phase 09 evidence:

- An HTTP `503 NOT_READY` response during active draining.
- Handling of active requests while shutdown is draining.
- The forced timeout path.
- SIGINT shutdown behavior.
- Concurrent independent-instance runtime behavior.

The preload does not provide an explicit application-level SQLite connection-close hook after draining; the current process and operational-lock design rely on process termination and operating-system resource release. This is an implementation boundary distinct from the scenarios that were simply not directly validated.

### Documentation validation

The functional and technical documents were reviewed statically against the repository and approved implementation scope. That review was not an exhaustive runtime verification of every assertion in every document. Operational examples and contracts should therefore be interpreted together with the current implementation and the explicit validation evidence available for the relevant phase.

## 5. Code Quality & Dependencies

The following results are historical references from the Roadmap and are not claims about the current working tree. Phase 10 removed legacy dependencies and files, so the present dependency composition may differ.

- **Validation limitation — ESLint findings:** A historical local JSON verification reported 77 errors and 5 warnings. The workflow treats lint findings as non-blocking under the approved policy, while ESLint execution failures and invalid report processing remain blocking. The historical count is not a current lint measurement and is not a lint pass.

- **Validation limitation — dependency audit:** A historical full dependency audit reported 17 findings: 13 moderate, 4 high, and 0 critical. The result was informational for the full audit. The historical high findings were accepted for the controlled local scope and were not evidence that production dependencies were unsafe in the validated configuration.

- **Validation limitation — production dependency gate:** The historical production-only audit reported zero findings at the validated baseline. The current workflow still treats high and critical production findings as blocking, but no new audit was run for this document and the historical zero must not be presented as a current audit result.

- **Environment / tool limitation — dependency installation warnings:** Historical Swagger UI React peer-dependency warnings remained non-blocking within the validated scope. They describe package-manager dependency metadata, not a demonstrated ShopHub runtime defect.

- **Validation limitation — installation and platform coverage:** Native modules and standalone runtime behavior were validated in the recorded environments, including a clean isolated Linux build in Phase 09. The repository does not establish an exhaustive matrix of operating systems, CPU architectures, Node.js patch versions, native toolchains, or package-manager versions.

## 6. Operational & Infrastructure Limitations

### Database lifecycle

- **SUT limitation:** A new instance requires the explicit `migrate` → `security:init` → `seed` → `verify` sequence before application startup can become ready. Startup does not initialize, repair, or seed the database automatically.

- **SUT limitation:** Baseline restoration is destructive to the active functional state, requires the application and other database users to be stopped, retires the previous security generation, and removes active sessions and guest carts. It preserves quarantine and recovery evidence but does not guarantee physical erasure of all historical data.

- **Validation limitation:** Initialization, restoration, recovery, filesystem interruption, power-loss behavior, true simultaneous concurrency, real-time expiry, and fault-injection coverage were not exhaustively reproduced in the accepted historical evidence. The implemented procedures and their preconditions remain the operational source of truth.

Refer to the [Operations Guide](ShopHub_Operations_Guide.md) for the explicit lifecycle commands and destructive-operation precautions.

### Docker

- **Validation limitation:** The validated container target is the Linux image built from the pinned Node.js 24.17.0 Debian slim base. The recorded evidence covered image construction, explicit initialization, non-root execution, persistent volume behavior, health, restart, and SIGTERM shutdown.

- **SUT limitation:** The container requires a persistent volume mounted at `/var/lib/shophub` for the complete instance bundle. Removing the volume is a separate destructive host operation. The image does not initialize an empty volume through its entrypoint.

- **Validation limitation:** The Docker baseline-restoration procedure is documented and statically aligned with the compiled operational CLI, interactive confirmation, volume usage, and post-restoration verification. The accepted Phase 09 evidence does not establish an exhaustive runtime validation of every Docker baseline-restoration and recovery failure path.

- **Environment / tool limitation:** The repository does not establish compatibility for unsupported host platforms, alternate CPU architectures, arbitrary bind-mount layouts, or Docker environments that do not provide the required Linux container behavior. No Docker Compose or external database service is part of the implemented scope.

### CI/CD

- **SUT limitation — workflow scope:** The current GitHub Actions workflow validates quality/build, standalone SUT lifecycle, HTTP health/catalog/storefront smoke, and container lifecycle behavior. It does not run a browser automation suite.

- **Intentional scope exclusion:** The workflow does not deploy ShopHub, publish container images, use a container registry, or provide a production delivery pipeline. It uses isolated CI instances, explicit initialization, health checks, and cleanup instead.

- **Validation limitation:** CI cleanup is implemented as best effort in always-run steps. The recorded evidence does not independently certify the absence of every residual runner, volume, or temporary resource after all failure modes.

### External database integration

- **Validation limitation:** An independent QA project may derive the SQLite path as `<SHOPHUB_DATA_DIR>/database/shophub.sqlite`, but direct SQLite access from an external project was not fully validated. Access depends on the configured instance, host/container boundary, filesystem permissions, and an explicitly authorized integration arrangement.

## 7. Intentional Out-of-Scope Capabilities

The following are deliberate project boundaries rather than missing ShopHub features:

- **Intentional scope exclusion:** Independent browser, API, database, security, accessibility, performance, or CI automation frameworks are owned by separate QA projects. ShopHub supplies the SUT and its operational contracts; it does not become the automation framework.

- **Intentional scope exclusion:** External test suites, test documentation, test plans, STD artifacts, reporting systems, and framework-specific setup are not part of the ShopHub application repository.

- **Intentional scope exclusion:** Production deployment infrastructure, public hosting, automated deployment, container registry publication, and production-grade orchestration are not required by the approved QA playground scope.

- **Intentional scope exclusion:** Commercial payment processing, regulatory certification, commercial availability guarantees, WCAG certification, and production performance guarantees are outside the SUT's approved purpose.

These exclusions should not be interpreted as defects or as commitments for a later ShopHub phase.

## 8. Implications for External QA Projects

External QA projects should:

- Use an isolated ShopHub instance with a distinct canonical hostname, port, instance ID, and data directory.
- Complete explicit database initialization and verification before testing a new instance.
- Use the Operations Guide for baseline restoration and recovery rather than deleting database or maintenance artifacts manually.
- Use the canonical SUT origin and verify hostname resolution before diagnosing application behavior.
- Check `/api/health` and readiness before starting UI or API scenarios.
- Treat historical coverage figures and accepted validation limitations as context, not as current pass/fail results.
- Provide independent browser and API coverage when those behaviors are in the consumer project's scope.
- Use direct database inspection only when the access path is explicitly authorized and isolated.
- Distinguish a ShopHub response or persistence failure from a hostname, dependency, container, database-permission, harness, or external-environment failure.

The primary integration references are:

- [ShopHub SRS](ShopHub_SRS.md)
- [ShopHub Architecture](ShopHub_Architecture.md)
- [ShopHub Operations Guide](ShopHub_Operations_Guide.md)
- [OpenAPI contract](openapi/openapi.json)
