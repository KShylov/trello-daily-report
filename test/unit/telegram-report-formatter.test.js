import assert from 'node:assert/strict';
import test from 'node:test';
import { formatTelegramReport } from '../../src/services/telegram-report-formatter.js';

const reportDate = '2026-12-10';

function createReport(overrides = {}) {
  return {
    reportDate,
    cardsWithOrders: [
      {
        orderNumbers: ['12345'],
        taskDescription: 'Prepare daily report',
        cardUrl: 'https://trello.com/c/order-card',
      },
    ],
    cardsWithoutOrders: [
      {
        taskDescription: 'Update documentation',
        cardUrl: 'https://trello.com/c/no-order-card',
      },
    ],
    ...overrides,
  };
}

test('formats a report with a dated heading', () => {
  const formattedReport = formatTelegramReport(createReport());

  assert.match(formattedReport, /^<b>Ежедневный отчёт за 2026-12-10<\/b>/);
});

test('includes sections for cards with and without order numbers', () => {
  const formattedReport = formatTelegramReport(createReport());

  assert.match(formattedReport, /<b>С номерами заказов<\/b>/);
  assert.match(formattedReport, /<b>Без номера заказа<\/b>/);
  assert.match(formattedReport, /Prepare daily report/);
  assert.match(formattedReport, /Update documentation/);
});

test('formats multiple order numbers for a card', () => {
  const formattedReport = formatTelegramReport(
    createReport({
      cardsWithOrders: [
        {
          orderNumbers: ['12345', '67890', 'ABC-123'],
          taskDescription: 'Process orders',
          cardUrl: 'https://trello.com/c/order-card',
        },
      ],
    }),
  );

  assert.match(formattedReport, /Заказ № 12345, 67890, ABC-123/);
});

test('escapes HTML characters in every dynamic text value', () => {
  const formattedReport = formatTelegramReport(
    createReport({
      reportDate: '2026-12-10',
      cardsWithOrders: [
        {
          orderNumbers: ['<123 & "A">', "O'Reilly"],
          taskDescription: `Fix <tag> & "quotes" and 'apostrophes'`,
          cardUrl: 'https://trello.com/c/card?name=a&value="b"',
        },
      ],
      cardsWithoutOrders: [],
    }),
  );

  assert.match(formattedReport, /&lt;123 &amp; &quot;A&quot;&gt;/);
  assert.match(formattedReport, /O&#39;Reilly/);
  assert.match(
    formattedReport,
    /Fix &lt;tag&gt; &amp; &quot;quotes&quot; and &#39;apostrophes&#39;/,
  );
  assert.match(
    formattedReport,
    /href="https:\/\/trello\.com\/c\/card\?name=a&amp;value=&quot;b&quot;"/,
  );
  assert.doesNotMatch(formattedReport, /<tag>/);
});

test('accepts absolute HTTPS card URLs and escapes URL query parameters', () => {
  const formattedReport = formatTelegramReport(
    createReport({
      cardsWithoutOrders: [
        {
          taskDescription: 'Review card',
          cardUrl: 'https://trello.com/c/card?source=report&view=daily',
        },
      ],
    }),
  );

  assert.match(
    formattedReport,
    /href="https:\/\/trello\.com\/c\/card\?source=report&amp;view=daily"/,
  );
});

test('rejects non-HTTPS, relative, malformed, and missing card URLs', () => {
  for (const cardUrl of [
    'http://trello.com/c/card',
    'javascript:alert(1)',
    '/c/card',
    'not a URL',
    '',
  ]) {
    assert.throws(
      () =>
        formatTelegramReport(
          createReport({
            cardsWithOrders: [],
            cardsWithoutOrders: [{ taskDescription: 'Task', cardUrl }],
          }),
        ),
      /cardsWithoutOrders\[0\]\.cardUrl must be an absolute HTTPS URL/,
    );
  }
});

test('rejects HTTPS card URLs containing a username or password', () => {
  for (const cardUrl of ['https://user@trello.com/c/card', 'https://:password@trello.com/c/card']) {
    assert.throws(
      () =>
        formatTelegramReport(
          createReport({
            cardsWithOrders: [],
            cardsWithoutOrders: [{ taskDescription: 'Task', cardUrl }],
          }),
        ),
      /absolute HTTPS URL without username or password/,
    );
  }
});

test('formats an empty report with a clear message in both sections', () => {
  const formattedReport = formatTelegramReport(
    createReport({
      cardsWithOrders: [],
      cardsWithoutOrders: [],
    }),
  );

  assert.match(formattedReport, /Ежедневный отчёт за 2026-12-10/);
  assert.match(formattedReport, /С номерами заказов<\/b>\nНет карточек\./);
  assert.match(formattedReport, /Без номера заказа<\/b>\nНет карточек\./);
});

test('shows an empty message for a section without dropping the other section', () => {
  const formattedReport = formatTelegramReport(
    createReport({
      cardsWithoutOrders: [],
    }),
  );

  assert.match(formattedReport, /Заказ № 12345/);
  assert.match(formattedReport, /Без номера заказа<\/b>\nНет карточек\./);
});

test('preserves the full report without truncating or splitting long content', () => {
  const taskDescription = 'Long task '.repeat(500);
  const formattedReport = formatTelegramReport(
    createReport({
      cardsWithOrders: [
        {
          orderNumbers: ['12345'],
          taskDescription,
          cardUrl: 'https://trello.com/c/long-task',
        },
      ],
      cardsWithoutOrders: [],
    }),
  );

  assert.ok(formattedReport.length > 4096);
  assert.ok(
    formattedReport.includes(
      `${taskDescription} (<a href="https://trello.com/c/long-task">Trello</a>)`,
    ),
  );
  assert.ok(formattedReport.endsWith('Нет карточек.'));
});

test('rejects invalid report models and card fields', () => {
  const invalidReports = [
    null,
    [],
    createReport({ reportDate: '2026-02-30' }),
    createReport({ reportDate: '10-12-2026' }),
    createReport({ cardsWithOrders: null }),
    createReport({ cardsWithoutOrders: {} }),
    createReport({
      cardsWithOrders: [
        {
          orderNumbers: [],
          taskDescription: 'Task',
          cardUrl: 'https://trello.com/c/card',
        },
      ],
    }),
    createReport({
      cardsWithOrders: [
        {
          orderNumbers: ['123'],
          taskDescription: '',
          cardUrl: 'https://trello.com/c/card',
        },
      ],
    }),
    createReport({
      cardsWithoutOrders: [
        {
          taskDescription: 'Task',
          cardUrl: 'https://trello.com/c/card',
        },
        null,
      ],
    }),
  ];

  for (const report of invalidReports) {
    assert.throws(() => formatTelegramReport(report));
  }
});
