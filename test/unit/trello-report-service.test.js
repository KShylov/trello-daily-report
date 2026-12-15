import assert from 'node:assert/strict';
import test from 'node:test';
import { formatTelegramReport } from '../../src/services/telegram-report-formatter.js';
import { createTrelloReportService } from '../../src/services/trello-report-service.js';

const reportDate = '2026-12-10';
const listId = 'synthetic-list-id';
const developmentPolicy = {
  appEnv: 'development',
  invertOrderNumbers: true,
};

function createCard(name, desc) {
  return {
    id: 'synthetic-card-id',
    closed: false,
    name,
    desc,
    due: '2026-12-10T10:00:00.000Z',
    start: null,
    dueComplete: false,
    dateCompleted: null,
    idList: 'synthetic-list-id',
  };
}

function createService(cards = [], reportPolicy = developmentPolicy) {
  const calls = [];
  const trelloClient = {
    async getListCards(...args) {
      calls.push(args);
      return cards;
    },
  };

  return {
    service: createTrelloReportService({ trelloClient, listId, reportPolicy }),
    calls,
  };
}

test('requests open incomplete cards for the exact effective date range', async () => {
  const { service, calls } = createService();

  await service.generateReport(reportDate);

  assert.deepEqual(calls, [
    [
      listId,
      {
        filter: 'open',
        completion: 'incomplete',
        dateRange: {
          from: reportDate,
          to: reportDate,
          field: 'effective',
        },
      },
    ],
  ]);
});

test('extracts numbers from name and description without matching across their boundary', async () => {
  const { service } = createService([createCard('ЗП', '4856')]);

  assert.deepEqual(await service.generateReport(reportDate), {
    reportDate,
    orderNumbers: [],
    shortOrderNumberIndexes: [],
    hasCardsWithoutOrderNumbers: true,
  });
});

test('globally deduplicates normalized numbers and preserves first appearance order', async () => {
  const cards = [createCard('зп4856', 'НФ00004566'), createCard('ЗП 4856', 'ЗП 4568')];
  const { service } = createService(cards);

  assert.deepEqual(await service.generateReport(reportDate), {
    reportDate,
    orderNumbers: ['ЗП-6584', 'ЗП-6654', 'ЗП-8654'],
    shortOrderNumberIndexes: [],
    hasCardsWithoutOrderNumbers: false,
  });
});

test('highlights a duplicate number when any source form has fewer than four digits', async () => {
  const cards = [createCard('ЗП-0123', ''), createCard('ЗП-0123 НФ 123', '')];
  const productionPolicy = { appEnv: 'production', invertOrderNumbers: false };
  const { service } = createService(cards, productionPolicy);
  const report = await service.generateReport(reportDate);

  assert.deepEqual(report, {
    reportDate,
    orderNumbers: ['ЗП-0123'],
    shortOrderNumberIndexes: [0],
    hasCardsWithoutOrderNumbers: false,
  });
  assert.match(formatTelegramReport(report), /⚠️ <b>ЗП-0123<\/b>/);
});

test('accepts each consistent application mode and applies its inversion policy', async () => {
  const cards = [createCard('ЗП4856', '')];
  const policies = [
    [{ appEnv: 'development', invertOrderNumbers: true }, 'ЗП-6584'],
    [{ appEnv: 'testing', invertOrderNumbers: true }, 'ЗП-6584'],
    [{ appEnv: 'production', invertOrderNumbers: false }, 'ЗП-4856'],
  ];

  for (const [reportPolicy, expectedOrderNumber] of policies) {
    const { service } = createService(cards, reportPolicy);

    assert.deepEqual((await service.generateReport(reportDate)).orderNumbers, [
      expectedOrderNumber,
    ]);
  }
});

test('normalizes numbers in production and records only short-number indexes', async () => {
  const cards = [createCard('НФ 123', 'ЗП-1234'), createCard('НФНФ 8', 'ЗП123456')];
  const productionPolicy = { appEnv: 'production', invertOrderNumbers: false };
  const { service } = createService(cards, productionPolicy);
  const report = await service.generateReport(reportDate);

  assert.deepEqual(report, {
    reportDate,
    orderNumbers: ['ЗП-0123', 'ЗП-1234', 'ЗП-0008', 'ЗП-3456'],
    shortOrderNumberIndexes: [0, 2],
    hasCardsWithoutOrderNumbers: false,
  });
  const formattedReport = formatTelegramReport(report);

  assert.match(formattedReport, /⚠️ <b>ЗП-0123<\/b>/);
  assert.match(formattedReport, /⚠️ <b>ЗП-0008<\/b>/);
  assert.match(formattedReport, /• Заказ № ЗП-1234/);
  assert.match(formattedReport, /• Заказ № ЗП-3456/);
});

test('rejects inconsistent report policies when creating the service', () => {
  const validClient = { getListCards: async () => [] };
  const inconsistentPolicies = [
    { appEnv: 'production', invertOrderNumbers: true },
    { appEnv: 'development', invertOrderNumbers: false },
    { appEnv: 'testing', invertOrderNumbers: false },
    { appEnv: 'staging', invertOrderNumbers: true },
    { invertOrderNumbers: true },
  ];

  for (const reportPolicy of inconsistentPolicies) {
    assert.throws(
      () => createTrelloReportService({ trelloClient: validClient, listId, reportPolicy }),
      /reportPolicy must use a supported APP_ENV and matching inversion setting/,
    );
  }
});

test('marks cards without order numbers without including card data', async () => {
  const cards = [
    createCard('ЗП4856', ''),
    createCard('Private card title', 'Private description and customer details'),
  ];
  const { service } = createService(cards);
  const report = await service.generateReport(reportDate);

  assert.deepEqual(report, {
    reportDate,
    orderNumbers: ['ЗП-6584'],
    shortOrderNumberIndexes: [],
    hasCardsWithoutOrderNumbers: true,
  });
  assert.doesNotMatch(
    JSON.stringify(report),
    /synthetic-card-id|Private card title|Private description/,
  );
});

test('returns an empty report for an empty card list', async () => {
  const { service } = createService();

  assert.deepEqual(await service.generateReport(reportDate), {
    reportDate,
    orderNumbers: [],
    shortOrderNumberIndexes: [],
    hasCardsWithoutOrderNumbers: false,
  });
});

test('rejects invalid report dates before calling TrelloClient', async () => {
  const { service, calls } = createService();

  for (const invalidDate of ['2026-2-10', '2026-02-30', 'not-a-date', 20261210, null]) {
    await assert.rejects(
      service.generateReport(invalidDate),
      /reportDate must be a valid date in YYYY-MM-DD format/,
    );
  }

  assert.deepEqual(calls, []);
});

test('rejects invalid dependencies and parameters', () => {
  const validClient = { getListCards: async () => [] };
  const invalidDependencies = [
    undefined,
    null,
    [],
    {},
    { trelloClient: {} },
    { trelloClient: validClient, listId: ' ', reportPolicy: developmentPolicy },
    { trelloClient: validClient, listId, reportPolicy: null },
    { trelloClient: validClient, listId, reportPolicy: { invertOrderNumbers: 'true' } },
  ];

  for (const dependencies of invalidDependencies) {
    assert.throws(() => createTrelloReportService(dependencies));
  }
});

test('returns only the formatter-compatible DTO fields', async () => {
  const { service } = createService([createCard('ЗП4856', 'Private card description')]);
  const report = await service.generateReport(reportDate);

  assert.deepEqual(Object.keys(report), [
    'reportDate',
    'orderNumbers',
    'shortOrderNumberIndexes',
    'hasCardsWithoutOrderNumbers',
  ]);
  assert.doesNotThrow(() => formatTelegramReport(report));
  assert.doesNotMatch(JSON.stringify(report), /Private card description|synthetic-card-id/);
});

test('propagates Trello errors without enriching them', async () => {
  const trelloError = new Error('Trello request failed');
  const service = createTrelloReportService({
    trelloClient: {
      async getListCards() {
        throw trelloError;
      },
    },
    listId,
    reportPolicy: developmentPolicy,
  });

  await assert.rejects(service.generateReport(reportDate), (error) => error === trelloError);
});
