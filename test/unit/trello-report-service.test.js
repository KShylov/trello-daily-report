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
    hasCardsWithoutOrderNumbers: true,
  });
});

test('globally deduplicates normalized numbers and preserves first appearance order', async () => {
  const cards = [createCard('зп4856', 'НФ00004566'), createCard('ЗП 4856', 'ЗП 4568')];
  const { service } = createService(cards);

  assert.deepEqual(await service.generateReport(reportDate), {
    reportDate,
    orderNumbers: ['зп6584', 'НФ66540000', 'ЗП 8654'],
    hasCardsWithoutOrderNumbers: false,
  });
});

test('accepts each consistent application mode and applies its inversion policy', async () => {
  const cards = [createCard('ЗП4856', '')];
  const policies = [
    [{ appEnv: 'development', invertOrderNumbers: true }, 'ЗП6584'],
    [{ appEnv: 'testing', invertOrderNumbers: true }, 'ЗП6584'],
    [{ appEnv: 'production', invertOrderNumbers: false }, 'ЗП4856'],
  ];

  for (const [reportPolicy, expectedOrderNumber] of policies) {
    const { service } = createService(cards, reportPolicy);

    assert.deepEqual((await service.generateReport(reportDate)).orderNumbers, [
      expectedOrderNumber,
    ]);
  }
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
    orderNumbers: ['ЗП6584'],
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
