# Project Instructions for GitHub Copilot

## 1. Project Overview

This project is a Trello Daily Report Worker.

Its purpose is to:

- Retrieve Trello cards from a configured board.
- Select cards relevant to a requested reporting date.
- Extract order numbers and task descriptions.
- Generate a compact daily report.
- Send the report to a configured Telegram chat.
- Support scheduled and manual report execution.

Do not change the agreed project architecture without explicit approval.

## 2. Technology Stack

- Node.js 26
- JavaScript ES Modules
- npm
- SQLite
- better-sqlite3
- SQL migrations (no ORM)
- Native Node.js fetch
- node-cron
- moment
- moment-timezone
- Pino logging
- Commander for CLI
- Docker and Docker Compose
- ESLint and Prettier
- Playwright Test in a separate test repository

## 3. Architecture

Use a modular monolith architecture.

The application is a long-running Worker.

There is:

- No Express server.
- No REST API.
- No frontend.
- No ORM.

Use manual dependency injection.

Separate responsibilities into modules:

- config
- clients
- services
- repositories
- database
- scheduler
- cli
- utils

External API communication must be isolated in dedicated clients:

- Trello client
- Telegram client

Business logic must not depend directly on HTTP implementation details.

## 4. JavaScript Rules

- Use modern JavaScript (ES6+).
- Use ES Modules exclusively.
- Use import/export syntax.
- Do not use CommonJS require/module.exports.
- Prefer const over let.
- Use let only when reassignment is necessary.
- Avoid var.
- Use async/await for asynchronous operations.
- Use descriptive names.
- Keep functions focused and small.
- Avoid unnecessary abstractions.
- Use explicit error handling.
- Do not introduce TypeScript unless explicitly requested.

## 5. Configuration and Security

- Store configuration in environment variables.
- Use .env for local configuration.
- Maintain .env.example without real secrets.
- Never commit .env files.
- Never hardcode API tokens, passwords, or chat IDs.
- Validate required configuration during application startup.
- Do not expose secrets in logs or error messages.

## 6. Trello Business Logic

Card selection rules:

1. Due Date has priority over Start Date.
2. If Due Date exists, use it.
3. Otherwise, if Start Date exists, use it.
4. If neither date exists, exclude the card.
5. Each card must appear only once in the report.

Extract order numbers from:

- Card name (Summary).
- Card description.

Cards without an order number must be included in a separate report section.

Support multiple boards in the future.

The Trello client must not be tightly coupled to a particular board.

Use server-side Trello filtering where possible, followed by final filtering and deduplication in Node.js.

## 7. Reporting and Telegram

- Generate a compact report suitable for a single Telegram message.
- Include order numbers, task descriptions, and Trello card links.
- Escape Telegram HTML special characters.
- Handle Telegram message length limits.
- If the report exceeds the limit, fail explicitly and notify about the error.
- Do not silently truncate report content.

## 8. Database

Use SQLite with better-sqlite3.

- Write SQL directly.
- Do not use an ORM.
- Use the Repository Pattern.
- Store schema migrations in separate SQL files.
- Maintain a schema migrations table.
- Store report execution history and statuses.
- Implement idempotency protection.
- Do not claim exactly-once Telegram delivery: Telegram does not provide an idempotency key for this workflow.

## 9. Scheduling and Execution

- Use node-cron.
- Use Europe/Kyiv timezone.
- Support graceful shutdown.
- Prevent parallel report execution.
- Implement recovery for missed reports after shutdown.
- Use bounded retries with backoff.
- Notify Telegram after final failure.

The CLI must support manual execution:

npm run report -- --date=YYYY-MM-DD

CLI and scheduled execution must use the same business logic.

Manual CLI execution must not start the scheduler.

## 10. Logging and Error Handling

- Use Pino.
- Write structured JSON logs.
- Handle errors explicitly.
- Do not silently swallow exceptions.
- Include useful operational context in logs.
- Never log credentials or tokens.

## 11. Docker

Production environment:

- node:26-bookworm-slim
- Multi-stage Docker build.
- Docker Compose.
- SQLite stored in a persistent Docker volume.
- Secrets supplied through environment variables.
- Healthcheck.
- restart: unless-stopped.
- Graceful container shutdown.

Do not include development-only dependencies or tools in the production image.

## 12. Testing

Tests are maintained in a separate repository.

Use Playwright Test with JavaScript ES Modules.

Testing strategy:

- Unit tests.
- Integration tests.
- API adapter contract tests.
- End-to-end tests.

Use:

- JSON fixtures.
- Test factories.
- Playwright fixtures.
- Injected fetch or a local mock server for external API tests.

Do not assume Nock intercepts native fetch.

Use a separate Trello test board and Telegram test bot for tests requiring real external services.

Never use production credentials or production data in tests.

## 13. Code Quality

- Follow ESLint rules.
- Use Prettier formatting.
- Keep modules cohesive.
- Avoid unnecessary dependencies.
- Prefer native Node.js functionality when appropriate.
- Do not add libraries without explaining why they are needed.

## 14. Working Rules for Copilot

Before making changes:

1. Inspect the existing project structure.
2. Read relevant source files.
3. Understand existing conventions.
4. Identify the smallest reasonable change.

When implementing:

- Do not rewrite unrelated modules.
- Do not introduce architectural changes without approval.
- Do not invent requirements.
- Do not create unnecessary files.
- Explain important design decisions.
- Prefer incremental changes.

After implementation:

1. Run relevant tests.
2. Run linting when configured.
3. Check formatting.
4. Summarize changed files.
5. Report any remaining issues.

If a requirement is ambiguous, ask before implementing it.
