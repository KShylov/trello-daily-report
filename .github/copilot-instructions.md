# Project Instructions for GitHub Copilot

## 1. Requirements Priority

Apply the project requirements in the following order:

1. Security and confidentiality requirements are mandatory for every component.
2. `docs/business-logic.md` is the normative source of agreed business rules.
3. `docs/architecture.md` describes the target architecture and does not override business rules.
4. This file provides engineering instructions for development and is not a source of new business requirements.

Do not invent rules to resolve a contradiction between these documents. Report the contradiction and request alignment before implementation.

## 2. Project Overview

This project is a Telegram bot for user-requested Trello reports. The
long-running process receives Telegram updates through Long Polling. The
existing CLI remains an auxiliary manual way to run a report.

Its purpose is to:

- Retrieve Trello cards from a configured list.
- Select cards relevant to a date requested by the user.
- Extract order numbers.
- Generate and send a compact report through the configured Telegram chat.
- Let the user choose a report date through the bot's menu and inline calendar.

Automatic scheduling and reports without a user request are out of scope. Do not
change the agreed project architecture without explicit approval.

## 3. Technology Stack

- Node.js 26
- JavaScript ES Modules
- npm
- SQLite
- better-sqlite3
- SQL migrations (no ORM)
- Native Node.js fetch
- moment
- moment-timezone
- Pino logging
- Commander for CLI
- Telegram Bot API Long Polling and Inline Keyboard
- Docker and Docker Compose
- ESLint and Prettier
- Playwright Test in a separate test repository

## 4. Architecture

Use a modular monolith architecture.

The application is a long-running Telegram bot process. It waits for user
commands and callback queries through Long Polling and generates reports only
when requested.

There is:

- No Express server.
- No REST API.
- No frontend.
- No ORM.
- No automatic Scheduler or scheduled report execution in the current scope.

Use manual dependency injection.

Separate responsibilities into modules:

- config
- clients
- services
- repositories
- database
- Telegram bot and command/callback handlers
- cli
- utils

External API communication must be isolated in dedicated clients:

- Trello client
- Telegram client

Business logic must not depend directly on HTTP implementation details.

## 5. JavaScript Rules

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

## 6. Configuration and Security

- Store configuration in environment variables.
- Use .env for local configuration.
- Maintain .env.example without real secrets.
- Never commit .env files.
- Never hardcode API tokens, passwords, or chat IDs.
- Validate required configuration during application startup.
- Do not expose secrets in logs or error messages.
- Read `.env` only when it is directly necessary for a specific agreed task.
- Never output or copy secret values into answers, logs, documentation, or test materials.
- Store secrets only in environment variables.
- Permit Telegram bot commands and callback queries only from the configured
  `TELEGRAM_CHAT_ID`.

## 7. Trello Business Logic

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

## 8. Reporting and Telegram

- Generate a compact report suitable for a single Telegram message.
- Send only order numbers permitted by the selected application mode.
- In `development`/`testing` mode, send only inverted order numbers.
- In `production` mode, send only original order numbers.
- Refuse to send if `APP_ENV` conflicts with `REPORT_INVERT_ORDER_NUMBERS`.
- Do not send card names or descriptions.
- Do not send Trello card links without separate approval.
- Cards without order numbers may be included only in generic warnings that reveal no card content.
- Escape Telegram HTML special characters.
- If the report exceeds the Telegram message length limit, fail explicitly and notify about the error.
- Never silently truncate report content.

The primary interaction is through a Telegram menu and Inline Keyboard calendar.
The main menu initially contains only “Сформировать отчёт”; do not create
unrequested menu features. Follow `docs/business-logic.md` for the calendar,
commands (`/start`, `/menu`, `/report`, `/today`, `/yesterday`, `/cancel`,
`/help`), and their behavior.

Accept commands and callback queries only from the configured
`TELEGRAM_CHAT_ID`. Route report requests through the existing report-generation
and delivery services. Do not duplicate report business logic in bot handlers.
The auxiliary CLI uses the same report logic and must not start Long Polling.

## 9. Privacy and Data Handling

- Do not store card names, card descriptions, order numbers, or customer personal data in SQLite, files, or logs.
- Use card content only temporarily in memory for date selection and extraction of required data.
- Do not log or persist raw Telegram Updates, callback contents, or report text.
- Do not include original card data in errors, diagnostic messages, or Telegram messages.
- Treat both original and inverted order numbers as sensitive data; inversion does not anonymize them.
- Do not claim exactly-once Telegram delivery. Telegram does not provide an idempotency key for this workflow.

## 10. Database

Use SQLite with better-sqlite3.

- Write SQL directly.
- Do not use an ORM.
- Use the Repository Pattern.
- Store schema migrations in separate SQL files.
- Maintain a schema migrations table.
- Store report execution history and statuses.
- Implement idempotency protection.
- SQLite may store technical execution metadata and information required for idempotency.
- Do not use SQLite or other inter-process locking to coordinate Single-flight between the bot and CLI.
- Never store Trello card names, descriptions, order numbers, or customer personal data.
- Implement only the minimum idempotency mechanism required by the agreed workflow.
- Do not introduce additional storage abstractions or infrastructure without a current need.

## 11. Runtime and Execution

- Keep the Telegram bot process running and receive updates through Long Polling.
- Generate reports only in response to explicit user requests.
- Do not add a Scheduler, automatic daily runs, automatic retries, or background
  report jobs in the current scope.
- Use `Europe/Kyiv` for calendar dates and report-date interpretation.
- Support graceful shutdown and enforce Single-flight within the bot process: only
  one bot report may run at a time.
- If another bot report request arrives during generation, do not start it in
  parallel, queue it, or retry it automatically.

The auxiliary CLI supports manual execution:

npm run report -- --date=YYYY-MM-DD

The CLI and Telegram bot must use the same report-generation and delivery logic.
CLI execution must not start the Telegram bot or any Scheduler. The CLI is a
separate process and has no Single-flight coordination with the bot; running
both at the same time is unsupported. Do not add inter-process locks or other
coordination infrastructure.

## 12. Logging and Error Handling

- Use Pino.
- Write structured JSON logs.
- Handle errors explicitly.
- Do not silently swallow exceptions.
- Include useful operational context in logs.
- Never log credentials or tokens.

## 13. Docker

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

## 14. Testing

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

## 15. Code Quality

- Follow ESLint rules.
- Use Prettier formatting.
- Keep modules cohesive.
- Avoid unnecessary dependencies.
- Prefer native Node.js functionality when appropriate.
- Do not add libraries without explaining why they are needed.

## 16. Development Simplicity

- Choose the simplest reliable solution sufficient for the current task.
- Do not create abstractions, universal mechanisms, extra modules, or infrastructure for future possibilities without real current need.
- Do not sacrifice security, correctness, readability, or maintainability for unnecessary simplicity.
- Reuse shared logic where justified, without introducing excessive generalization.
- Prefer built-in Node.js capabilities and well-established dependencies.
- Do not implement custom alternatives to existing tools without a justified reason.
- Choose solutions with the lowest reasonable maintenance cost.
- Keep code understandable, testable, and convenient to evolve.

## 17. Working Rules for Copilot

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
