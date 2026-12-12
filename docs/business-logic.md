# Trello Daily Report: business logic

This document records the agreed business rules for the daily Trello report. It
describes intended application behavior; it does not imply that every stage is
already implemented.

## Purpose

Each day, prepare a report for open Trello cards that are not marked complete
and are scheduled for the report date, then deliver the report through
Telegram. The report date is the current calendar date in `Europe/Kyiv`.

## Schedule

- Run every day at 08:00.
- Interpret the schedule in the `Europe/Kyiv` time zone.
- Use the existing `node-cron` scheduler.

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
Discard the original spelling when processing finishes; never persist or transmit
it through logs, files, SQLite, or Telegram.

## Order number transformation

Keep the transformation in a separate `OrderNumberTransformer` module. When
enabled, it reverses only the digits of an order number; it leaves the Cyrillic
prefix unchanged and preserves leading zeroes.

Examples:

- `ЗП4856` becomes `ЗП6584`.
- `НФ00004566` becomes `НФ66540000`.

Control this behavior with the `REPORT_INVERT_ORDER_NUMBERS` environment
variable. It is a boolean setting: `true` enables digit reversal, and `false`
disables it. The default is `false`.

This setting controls transformation only. It does not authorize sending order
numbers to Telegram. Under the current privacy restriction, real order numbers
from Trello must not be sent to Telegram, regardless of this setting's value.

## Privacy requirements

- Card names and descriptions may be processed temporarily in memory for date
  selection and order-number extraction only.
- Do not write card contents or real order numbers to SQLite, files, logs, or
  error messages.
- Do not send card names, descriptions, or real order numbers to Telegram.
- Treat transformed order numbers as sensitive derived data; transformation
  does not make them safe to persist, log, or transmit.
- Keep report formatting and delivery limited to data explicitly approved as
  safe for external transmission. Until that is defined and implemented, do not
  connect real Trello order numbers to the Telegram formatter.

## Report contents

The report is logically divided into two sections:

- Extracted order numbers.
- Warnings for cards where no order number was found.

Do not include card names or descriptions in warnings or send them to Telegram.
Until a safe anonymization method is agreed, warnings must contain only generic
text with no information identifying or describing a specific card.

The Telegram formatter must not receive real or inverted order numbers. It may
receive only report metadata explicitly approved for external transmission.
