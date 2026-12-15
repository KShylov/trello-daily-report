import assert from 'node:assert/strict';
import test from 'node:test';
import { formatTelegramReport } from '../../src/services/telegram-report-formatter.js';

const reportDate = '2026-12-10';

function createReport(overrides = {}) {
  return {
    reportDate,
    orderNumbers: ['ЗП-6584', 'ЗП-4000'],
    shortOrderNumberIndexes: [],
    hasCardsWithoutOrderNumbers: true,
    ...overrides,
  };
}

test('formats report date and multiple permitted order numbers', () => {
  const formattedReport = formatTelegramReport(createReport());

  assert.equal(
    formattedReport,
    [
      '<b>Ежедневный отчёт за 2026-12-10</b>',
      '<b>Номера заказов</b>\n• Заказ № ЗП-6584\n• Заказ № ЗП-4000',
      '<b>Предупреждения</b>\nЕсть карточки без найденных номеров заказов.',
    ].join('\n\n'),
  );
});

test('highlights only short original numbers with Telegram-supported HTML', () => {
  const formattedReport = formatTelegramReport(
    createReport({
      orderNumbers: ['ЗП-0123', 'ЗП-4856', 'ЗП-3456'],
      shortOrderNumberIndexes: [0],
      hasCardsWithoutOrderNumbers: false,
    }),
  );

  assert.match(formattedReport, /⚠️ <b>ЗП-0123<\/b>/);
  assert.match(formattedReport, /• Заказ № ЗП-4856/);
  assert.match(formattedReport, /• Заказ № ЗП-3456/);
  assert.equal((formattedReport.match(/⚠️/g) ?? []).length, 1);
});

test('formats a report with no order numbers', () => {
  const formattedReport = formatTelegramReport(
    createReport({
      orderNumbers: [],
      hasCardsWithoutOrderNumbers: false,
    }),
  );

  assert.match(formattedReport, /<b>Номера заказов<\/b>\nНет номеров заказов\./);
  assert.match(formattedReport, /<b>Предупреждения<\/b>\nНет предупреждений\./);
});

test('includes only a generic warning when cards without order numbers exist', () => {
  const formattedReport = formatTelegramReport(
    createReport({
      orderNumbers: [],
      hasCardsWithoutOrderNumbers: true,
    }),
  );

  assert.match(
    formattedReport,
    /<b>Предупреждения<\/b>\nЕсть карточки без найденных номеров заказов\./,
  );
});

test('omits the missing-order warning when none is required', () => {
  const formattedReport = formatTelegramReport(
    createReport({
      hasCardsWithoutOrderNumbers: false,
    }),
  );

  assert.match(formattedReport, /<b>Предупреждения<\/b>\nНет предупреждений\./);
  assert.doesNotMatch(formattedReport, /Есть карточки без найденных номеров заказов/);
});

test('escapes HTML special characters in order numbers', () => {
  const formattedReport = formatTelegramReport(
    createReport({
      orderNumbers: ['<&"ЗП">', "O'Reilly"],
      hasCardsWithoutOrderNumbers: false,
    }),
  );

  assert.match(formattedReport, /&lt;&amp;&quot;ЗП&quot;&gt;/);
  assert.match(formattedReport, /O&#39;Reilly/);
  assert.doesNotMatch(formattedReport, /<ЗП>/);
});

test('rejects malformed or non-existent report dates', () => {
  for (const invalidDate of ['10-12-2026', '2026-2-10', '2026-02-30', 'not-a-date', '']) {
    assert.throws(
      () => formatTelegramReport(createReport({ reportDate: invalidDate })),
      /reportDate must be a valid date in YYYY-MM-DD format/,
    );
  }
});

test('rejects null, arrays, and objects with an invalid structure', () => {
  for (const invalidReport of [
    null,
    [],
    {},
    { reportDate, orderNumbers: [], shortOrderNumberIndexes: [] },
    { reportDate, shortOrderNumberIndexes: [], hasCardsWithoutOrderNumbers: false },
  ]) {
    assert.throws(() => formatTelegramReport(invalidReport));
  }
});

test('rejects missing and incorrectly typed report fields', () => {
  const invalidReports = [
    createReport({ reportDate: 20261210 }),
    createReport({ orderNumbers: 'ЗП6584' }),
    createReport({ shortOrderNumberIndexes: '0' }),
    createReport({ hasCardsWithoutOrderNumbers: 'true' }),
    createReport({ hasCardsWithoutOrderNumbers: null }),
  ];

  for (const report of invalidReports) {
    assert.throws(() => formatTelegramReport(report));
  }
});

test('rejects invalid short-number indexes', () => {
  for (const shortOrderNumberIndexes of [[-1], [2], [0, 0], [0.5], ['0']]) {
    assert.throws(
      () => formatTelegramReport(createReport({ shortOrderNumberIndexes })),
      /shortOrderNumberIndexes must contain unique valid order number indexes/,
    );
  }
});

test('rejects empty strings and invalid order number entries', () => {
  for (const invalidOrderNumbers of [[''], ['   '], [123], [null], [undefined]]) {
    assert.throws(
      () => formatTelegramReport(createReport({ orderNumbers: invalidOrderNumbers })),
      /orderNumbers\[0\] must be a non-empty string/,
    );
  }
});

test('rejects task descriptions, card URLs, and any other unsupported fields', () => {
  const disallowedFields = [
    { taskDescription: 'Private task details' },
    { cardUrl: 'https://trello.com/c/private-card' },
    { cardName: 'Private card name' },
    { desc: 'Private card description' },
    { customerData: 'Private customer data' },
    { trelloUrl: 'https://trello.com/c/private-card' },
  ];

  for (const fields of disallowedFields) {
    assert.throws(
      () => formatTelegramReport(createReport(fields)),
      /Report contains unsupported or missing fields/,
    );
  }
});

test('rejects a Trello card object instead of an order number string', () => {
  assert.throws(
    () =>
      formatTelegramReport(
        createReport({
          orderNumbers: [{ id: 'card-id', name: 'Private card name', desc: 'Private description' }],
        }),
      ),
    /orderNumbers\[0\] must be a non-empty string/,
  );
});

test('formatted output contains no card content, URLs, or unrelated input data', () => {
  const formattedReport = formatTelegramReport(createReport());

  assert.doesNotMatch(
    formattedReport,
    /taskDescription|cardUrl|cardName|Private task details|Private customer data|trello\.com/,
  );
});
