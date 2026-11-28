# ShopHub — Project Instructions

## Project Purpose

ShopHub is a full-stack ecommerce System Under Test (SUT) designed for professional QA and QA Automation training.

The goal is to build a functional, stable, reproducible, and controllable application. ShopHub is neither a test automation framework nor a commercial production application.

Independent automation frameworks belong in separate repositories.

## Engineering Principles

- Apply Simplicity First, Testability by Design, and Incremental Development.
- Prioritize functional progress of the SUT.
- Prefer simple, direct, and maintainable solutions.
- Keep engineering and validation effort proportional to technical risk and complexity.
- Avoid overengineering, speculative abstractions, unnecessary bureaucracy, and redundant documentation.
- Identify and report disproportionate procedures before continuing.

The development process must serve the project, not become the project itself.

## Architecture and Scope

- Follow the approved architecture, repository contracts, and current authorized implementation scope.
- Preserve existing functionality and approved architectural decisions.
- Maintain clear separation between presentation, REST API, services, repositories, and persistence.
- Keep repositories synchronous, server-only, and transaction-aware.
- Keep business rules, authorization, and transaction orchestration in the service layer.
- Do not introduce new abstractions, dependencies, features, or architectural changes without explicit approval.
- Do not bypass security controls or persistence constraints.

## Working Rules

- Perform only explicitly authorized work.
- Obtain user approval before modifying files, dependencies, configuration, or Git state.
- Do not expand the approved scope or start subsequent implementation steps automatically.
- Avoid unrelated changes and speculative refactoring.
- Use English for repository code, identifiers, comments, and documentation.
- Provide complete diffs of all modified files for review.
- Report relevant findings, limitations, and technical blockers accurately.

## Validation and Evidence

- Validate behavior against approved contracts and actual technical risks.
- Prefer direct, focused, and reproducible validation.
- Use existing validation mechanisms when suitable.
- Execute tests or runtime validations only when explicitly authorized.
- Avoid unnecessary validation harnesses, repetitive integrity checks, and exhaustive reporting by default.
- Do not repeat successful validations without a concrete technical reason.
- Distinguish SUT defects from tooling, harness, environment, and evidence-processing failures.
- Do not treat minor documentation limitations as technical blockers without evidence.
- Never claim successful validation without supporting evidence.
- Report unresolved technical failures without hiding or weakening them.

---
