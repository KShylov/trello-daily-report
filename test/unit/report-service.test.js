import assert from 'node:assert/strict';
import test from 'node:test';
import { createReportService } from '../../src/services/report-service.js';

const reportDate = '2026-12-10';
const report = {
  reportDate,
  orderNumbers: ['ЗП-6584', 'ЗП-4000'],
  shortOrderNumberIndexes: [],
  hasCardsWithoutOrderNumbers: true,
};
const formattedMessage = [
  '<b>Ежедневный отчёт за 2026-12-10</b>',
  '<b>Номера заказов</b>\n• Заказ № ЗП-6584\n• Заказ № ЗП-4000',
  '<b>Предупреждения</b>\nЕсть карточки без найденных номеров заказов.',
].join('\n\n');

test('runs Trello report, formats its DTO, sends the message, and returns Telegram result', async () => {
  const calls = [];
  const telegramResult = { message_id: 42 };
  let formattingStarted = false;
  const reportDto = new Proxy(report, {
    get(target, property, receiver) {
      if (property === 'orderNumbers' && !formattingStarted) {
        calls.push('format');
        formattingStarted = true;
      }

      return Reflect.get(target, property, receiver);
    },
  });
  const service = createReportService({
    trelloReportService: {
      async generateReport(date) {
        calls.push(['generateReport', date]);
        return reportDto;
      },
    },
    telegramClient: {
      async sendMessage(message) {
        calls.push(['sendMessage', message]);
        return telegramResult;
      },
    },
  });

  assert.equal(await service.runReport(reportDate), telegramResult);
  assert.deepEqual(calls, [
    ['generateReport', reportDate],
    'format',
    ['sendMessage', formattedMessage],
  ]);
});

test('propagates Trello errors unchanged without calling TelegramClient', async () => {
  const trelloError = new Error('Trello report failed');
  let sendMessageCalled = false;
  const service = createReportService({
    trelloReportService: {
      async generateReport() {
        throw trelloError;
      },
    },
    telegramClient: {
      async sendMessage() {
        sendMessageCalled = true;
      },
    },
  });

  await assert.rejects(service.runReport(reportDate), (error) => error === trelloError);
  assert.equal(sendMessageCalled, false);
});

test('propagates formatter errors unchanged without calling TelegramClient', async () => {
  const formattingError = new Error('Report formatting failed');
  const invalidReport = Object.defineProperty({ ...report }, 'reportDate', {
    enumerable: true,
    get() {
      throw formattingError;
    },
  });
  let sendMessageCalled = false;
  const service = createReportService({
    trelloReportService: {
      async generateReport() {
        return invalidReport;
      },
    },
    telegramClient: {
      async sendMessage() {
        sendMessageCalled = true;
      },
    },
  });

  await assert.rejects(service.runReport(reportDate), (error) => error === formattingError);
  assert.equal(sendMessageCalled, false);
});

test('propagates Telegram errors unchanged', async () => {
  const telegramError = new Error('Telegram delivery failed');
  const service = createReportService({
    trelloReportService: {
      async generateReport() {
        return report;
      },
    },
    telegramClient: {
      async sendMessage() {
        throw telegramError;
      },
    },
  });

  await assert.rejects(service.runReport(reportDate), (error) => error === telegramError);
});

test('rejects invalid service dependencies', () => {
  const validTrelloReportService = { generateReport: async () => report };
  const validTelegramClient = { sendMessage: async () => ({}) };
  const invalidDependencies = [
    undefined,
    null,
    [],
    {},
    { trelloReportService: {}, telegramClient: validTelegramClient },
    { trelloReportService: validTrelloReportService, telegramClient: {} },
    { trelloReportService: null, telegramClient: validTelegramClient },
    { trelloReportService: validTrelloReportService, telegramClient: null },
  ];

  for (const dependencies of invalidDependencies) {
    assert.throws(() => createReportService(dependencies), TypeError);
  }
});
