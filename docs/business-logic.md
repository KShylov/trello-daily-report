# Trello Daily Report: business logic

This document records the agreed business rules for the daily Trello report. It
describes intended application behavior; it does not imply that every stage is
already implemented.

## Normative status

This document is the normative source of the project's agreed business rules.
Its rules take priority over conflicting general engineering instructions.
`docs/architecture.md` describes the target architecture and cannot independently
change agreed business behavior. Security and confidentiality requirements are
mandatory regardless of the other documents.

If a contradiction or ambiguity is found, do not invent a resolution.
Report the problem and request alignment before implementation.

## Privacy summary

Implementation of this business logic must also comply with the following
privacy restrictions:

- Trello card content is used only temporarily in memory.
- Card names, descriptions, order numbers, and customer personal data must not
  be stored in SQLite, files, or logs.
- Card names and descriptions must not be sent to Telegram.
- Trello links must not be sent without separate approval.
- Inverting an order number does not anonymize it.

## Purpose

The primary function of the first version is to let a user request a report
through the Telegram bot, choose a calendar date, and receive the report for
that date. Generate reports only in response to an explicit user request.
Automatic daily report generation is out of scope.

Interpret calendar dates, including today and yesterday, in `Europe/Kyiv`.

## Telegram interaction

The bot receives Telegram updates through Long Polling. Buttons are the primary
interaction method; commands are an alternative.

The main menu initially contains one action: **Сформировать отчёт**. Selecting
it opens an interactive Inline Keyboard calendar. The calendar displays the
current month in `Europe/Kyiv`, allows navigation to the previous and next month,
and allows the user to select a day. It also provides quick selection of today and yesterday,
an option to cancel, and a way to return to the main menu. Telegram does not
provide a universal built-in message calendar; implement this interaction with
Inline Keyboard buttons.

Support these commands:

- `/start` starts the bot interaction and displays the main menu.
- `/menu` returns to the main menu.
- `/report` starts report-date selection by displaying the calendar.
- `/today` requests a report for the current `Europe/Kyiv` calendar date.
- `/yesterday` requests a report for the previous `Europe/Kyiv` calendar date.
- `/cancel` cancels the current report-request interaction.
- `/help` displays help for the available menu actions and commands.

After a report is delivered, allow the user to request another report or return
to the main menu. The existing CLI remains an auxiliary manual way to run a
report and must use the same report-generation and delivery logic.

Accept commands and callback queries only from the configured
`TELEGRAM_CHAT_ID`. Generate no report without an explicit user action. Do not
run a Scheduler, automatic daily reports, or automatic report retries.

Single-flight applies within the Telegram bot process: only one report may be
generated at a time. If another report request arrives while one is being
generated, it must not start parallel processing, be queued, or be retried
automatically.

The CLI runs in a separate process and uses the same business logic and
services, but Single-flight is not coordinated between the CLI and the bot.
Running the CLI while the bot is generating a report is unsupported. The CLI
does not start Telegram Long Polling or a Scheduler.

## Retrieving cards

Use the existing `TrelloClient` to retrieve cards from the configured Trello
list, passing these filters:

```js
{
  filter: 'open',
  completion: 'incomplete',
}
```

The equivalent diagnostic command is:

```sh
npm run trello:check -- --filter=open --completion=incomplete
```

Do not duplicate the client's state or completion filtering in the report
service. `open` means `closed === false`; `incomplete` means
`dueComplete === false`. These are separate card properties.

## Selecting cards by date

For each retrieved card:

1. Use `due` when it is present.
2. Otherwise, use `start`.
3. Exclude the card if both dates are absent.
4. Convert the selected timestamp to its calendar date in `Europe/Kyiv`.
5. Include the card only when that date equals the report date.

## Extracting order numbers

Search both the card's `name` and `desc` in memory. Accept only the agreed
Cyrillic-prefix formats, without case sensitivity:

- `ЗП4856`
- `ЗП 4568`
- `ЗП-4566`
- `НФ0000-4565`
- `НФ00004566`
- `НФ 00004566`
- `НФ0000 - 4565`

Matching must be strict: do not accept partial matches embedded in longer
identifiers. Deduplicate matches by their normalized value while retaining the
first occurrence's original spelling only temporarily in memory for processing.
Discard it when processing finishes. Never persist the original spelling in
SQLite, files, logs, or error messages. Its Telegram representation is governed
by the explicitly selected sending mode below.

Each listed format has its own exact digit grouping. `ЗП` formats contain exactly
four digits. `НФ0000-4565` and `НФ0000 - 4565` contain four digits on each side
of their separator; the continuous and space-after-prefix `НФ` formats contain
exactly eight consecutive digits. Do not apply one format's grouping to another.

Alphabetic text may immediately follow a complete order number and is not part
of the match, for example `ЗП 2850лариса` or `нф0000-4545лариса`. If any
additional digit immediately follows the complete numeric part, reject the
number rather than extracting a prefix: `ЗП 28501` and `НФ0000-45451` are not
matches. Existing boundaries before a number remain strict.

## Order number transformation

Keep the transformation in a separate `OrderNumberTransformer` module. When
enabled, it reverses only the digits of an order number; it leaves the Cyrillic
prefix unchanged and preserves leading zeroes.

Examples:

- `ЗП4856` becomes `ЗП6584`.
- `НФ00004566` becomes `НФ66540000`.

`APP_ENV` and `REPORT_INVERT_ORDER_NUMBERS` are required environment settings.
`APP_ENV` accepts only `development`, `testing`, or `production`.
`REPORT_INVERT_ORDER_NUMBERS` accepts only the string values `true` and `false`.
Neither setting has a default. They must be consistent:

- `development` requires `REPORT_INVERT_ORDER_NUMBERS=true`.
- `testing` requires `REPORT_INVERT_ORDER_NUMBERS=true`.
- `production` requires `REPORT_INVERT_ORDER_NUMBERS=false`.

If either setting is absent, has an invalid value, or conflicts with the other,
the configuration is invalid and application startup must be refused.

## Sending mode

The sending mode must be explicitly selected as development/testing or
production. Do not infer it from the inversion setting, and do not silently
fall back to another mode.

- In development/testing mode, send only inverted order numbers to Telegram.
- In production mode, send only original order numbers to Telegram.
- Keep `REPORT_INVERT_ORDER_NUMBERS` consistent with the selected mode:
  `true` in development/testing and `false` in production. Refuse to send if
  the setting and mode conflict; never send the other representation as a
  fallback.

Inverted numbers are not anonymized. Both original and inverted numbers are
sensitive data, even when sent only in the mode specified above.

## Privacy requirements

- Card names and descriptions may be processed temporarily in memory for date
  selection and order-number extraction. Process card data temporarily in
  memory only.
- Do not write card contents or original or inverted order numbers to SQLite,
  files, logs, or error messages.
- Never send card names or descriptions to Telegram.
- Order numbers are sensitive. Telegram transmission is allowed only according
  to the explicit sending mode above; inversion does not anonymize them.
- Do not claim that avoiding persistent storage means that personal data is not
  processed.
- Permit Telegram bot commands only from the configured `Telegram Chat ID`.

## Report contents

The report is logically divided into two sections:

- Extracted order numbers.
- Warnings for cards where no order number was found.

Warnings must not include card names or descriptions. Until a safe
anonymization method is agreed, they must contain only generic text with no
information about a specific card.

The Telegram formatter may receive order numbers only in the representation
permitted by the explicitly selected sending mode. It must not receive card
names or descriptions. Other formatter inputs must be report metadata explicitly
approved for external transmission.

## Future bot capabilities

Potential future directions, not detailed implementation requirements:

- Column-loading calculator.
- Column sizing calculator.
- Softening and filtration valve settings calculator.
- Reference information.
