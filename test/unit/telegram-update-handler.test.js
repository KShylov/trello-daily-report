import assert from 'node:assert/strict';
import test from 'node:test';
import { createTelegramUpdateHandler } from '../../src/bot/update-handler.js';

const chatId = '-100123456789';

function createTelegramClient() {
  const calls = [];

  return {
    calls,
    async sendMessage(...args) {
      calls.push({ method: 'sendMessage', args });
    },
    async editMessageText(...args) {
      calls.push({ method: 'editMessageText', args });
    },
    async answerCallbackQuery(...args) {
      calls.push({ method: 'answerCallbackQuery', args });
    },
  };
}

function createHandler(options) {
  return createTelegramUpdateHandler({
    reportService: { async runReport() {} },
    logger: { warn() {} },
    chatId,
    ...options,
  });
}

test('ignores unauthorized messages before reading their text', async () => {
  const telegramClient = createTelegramClient();
  const handleUpdate = createHandler({ telegramClient });
  let messageTextRead = false;

  await handleUpdate({
    message: {
      chat: { id: 'another-chat' },
      get text() {
        messageTextRead = true;
        return '/start';
      },
    },
  });

  assert.equal(messageTextRead, false);
  assert.deepEqual(telegramClient.calls, []);
});

test('ignores unauthorized callbacks before reading callback data', async () => {
  const telegramClient = createTelegramClient();
  const handleUpdate = createHandler({ telegramClient });
  let callbackDataRead = false;

  await handleUpdate({
    callback_query: {
      id: 'callback-id',
      message: { chat: { id: 'another-chat' } },
      get data() {
        callbackDataRead = true;
        return 'report:start';
      },
    },
  });

  assert.equal(callbackDataRead, false);
  assert.deepEqual(telegramClient.calls, []);
});

test('/start and /menu show the main menu with one report button', async () => {
  const telegramClient = createTelegramClient();
  const handleUpdate = createHandler({ telegramClient });

  await handleUpdate({
    message: { chat: { id: Number(chatId) }, text: '/start@daily_report_bot' },
  });
  await handleUpdate({ message: { chat: { id: Number(chatId) }, text: '/menu' } });

  const expectedMarkup = {
    inline_keyboard: [[{ text: 'Сформировать отчёт', callback_data: 'report:start' }]],
  };

  assert.deepEqual(telegramClient.calls, [
    { method: 'sendMessage', args: ['Выберите действие:', { replyMarkup: expectedMarkup }] },
    { method: 'sendMessage', args: ['Выберите действие:', { replyMarkup: expectedMarkup }] },
  ]);
});

test('/help sends a short list of supported commands', async () => {
  const telegramClient = createTelegramClient();
  const handleUpdate = createHandler({ telegramClient });

  await handleUpdate({ message: { chat: { id: chatId }, text: '/help' } });

  assert.deepEqual(telegramClient.calls, [
    {
      method: 'sendMessage',
      args: [
        [
          'Доступные команды:',
          '/start — открыть главное меню',
          '/menu — открыть главное меню',
          '/report — выбрать дату отчёта',
          '/today — выбрать сегодня',
          '/yesterday — выбрать вчера',
          '/cancel — отменить и открыть меню',
          '/help — показать справку',
        ].join('\n'),
      ],
    },
  ]);
});

test('opens the current calendar in the existing menu message', async () => {
  const telegramClient = createTelegramClient();
  const handleUpdate = createHandler({
    telegramClient,
    now: () => new Date('2026-12-14T10:00:00.000Z'),
  });

  await handleUpdate({
    callback_query: {
      id: 'callback-id',
      message: { chat: { id: Number(chatId) }, message_id: 17 },
      data: 'report:start',
    },
  });

  assert.equal(telegramClient.calls[0].method, 'answerCallbackQuery');
  assert.deepEqual(telegramClient.calls[0].args, ['callback-id']);
  assert.equal(telegramClient.calls[1].method, 'editMessageText');
  assert.equal(telegramClient.calls[1].args[0], 17);
  assert.match(telegramClient.calls[1].args[1], /^Декабрь 2026\nПн/);
  assert.ok(
    telegramClient.calls[1].args[2].replyMarkup.inline_keyboard
      .flat()
      .some((button) => button.text === 'Сегодня'),
  );
});

test('acknowledges an authorized unknown callback without running an action', async () => {
  const telegramClient = createTelegramClient();
  const handleUpdate = createHandler({ telegramClient });

  await handleUpdate({
    callback_query: {
      id: 'callback-id',
      message: { chat: { id: chatId } },
      data: 'unknown-action',
    },
  });

  assert.deepEqual(telegramClient.calls, [
    { method: 'answerCallbackQuery', args: ['callback-id'] },
  ]);
});

test('/report sends the calendar for the current Europe/Kyiv month', async () => {
  const telegramClient = createTelegramClient();
  const handleUpdate = createHandler({
    telegramClient,
    now: () => new Date('2026-12-13T22:30:00.000Z'),
  });

  await handleUpdate({ message: { chat: { id: chatId }, text: '/report' } });

  assert.equal(telegramClient.calls[0].method, 'sendMessage');
  assert.match(telegramClient.calls[0].args[0], /^Декабрь 2026\nПн/);
});

test('/today and /yesterday pass their resolved Kyiv dates to ReportService', async () => {
  const telegramClient = createTelegramClient();
  const reportDates = [];
  const reportService = {
    async runReport(date) {
      reportDates.push(date);
    },
  };
  const todayHandler = createHandler({
    telegramClient,
    reportService,
    now: () => new Date('2026-12-13T22:30:00.000Z'),
  });
  const yesterdayHandler = createHandler({
    telegramClient,
    reportService,
    now: () => new Date('2026-12-13T22:30:00.000Z'),
  });

  await todayHandler({ message: { chat: { id: chatId }, text: '/today' } });
  await yesterdayHandler({ message: { chat: { id: chatId }, text: '/yesterday' } });

  assert.deepEqual(reportDates, ['2026-12-14', '2026-12-13']);
});

test('calendar quick-date callbacks pass resolved Kyiv dates to ReportService', async () => {
  const reportDates = [];
  const reportService = {
    async runReport(date) {
      reportDates.push(date);
    },
  };

  for (const [id, data] of [
    ['today-callback', 'calendar:today'],
    ['yesterday-callback', 'calendar:yesterday'],
  ]) {
    const handleUpdate = createHandler({
      telegramClient: createTelegramClient(),
      reportService,
      now: () => new Date('2026-12-13T22:30:00.000Z'),
    });

    await handleUpdate({
      callback_query: {
        id,
        message: { chat: { id: chatId } },
        data,
      },
    });
  }

  assert.deepEqual(reportDates, ['2026-12-14', '2026-12-13']);
});

test('/cancel returns to the main menu', async () => {
  const telegramClient = createTelegramClient();
  const handleUpdate = createHandler({ telegramClient });

  await handleUpdate({ message: { chat: { id: chatId }, text: '/cancel' } });

  assert.equal(telegramClient.calls[0].method, 'sendMessage');
  assert.equal(telegramClient.calls[0].args[0], 'Выберите действие:');
});

test('navigates months by editing the same calendar message', async () => {
  const telegramClient = createTelegramClient();
  const handleUpdate = createHandler({ telegramClient });

  await handleUpdate({
    callback_query: {
      id: 'callback-id',
      message: { chat: { id: chatId }, message_id: 22 },
      data: 'calendar:month:2027-01',
    },
  });

  assert.equal(telegramClient.calls[0].method, 'answerCallbackQuery');
  assert.equal(telegramClient.calls[1].method, 'editMessageText');
  assert.equal(telegramClient.calls[1].args[0], 22);
  assert.match(telegramClient.calls[1].args[1], /^Январь 2027\nПн/);
});

test('calendar day selection passes the checked date to ReportService', async () => {
  const telegramClient = createTelegramClient();
  const reportDates = [];
  let resolveReport;
  const reportPending = new Promise((resolve) => {
    resolveReport = resolve;
  });
  const handleUpdate = createHandler({
    telegramClient,
    reportService: {
      runReport(date) {
        reportDates.push(date);
        return reportPending;
      },
    },
  });

  await handleUpdate({
    callback_query: {
      id: 'callback-id',
      message: { chat: { id: chatId }, message_id: 33 },
      data: 'calendar:day:2026-12-14',
    },
  });

  assert.deepEqual(reportDates, ['2026-12-14']);
  assert.deepEqual(telegramClient.calls, [
    { method: 'answerCallbackQuery', args: ['callback-id'] },
  ]);
  resolveReport();
});

test('calendar cancel and menu callbacks return to the main menu', async () => {
  const telegramClient = createTelegramClient();
  const handleUpdate = createHandler({ telegramClient });

  for (const [id, data] of [
    ['cancel-callback', 'calendar:cancel'],
    ['menu-callback', 'calendar:menu'],
  ]) {
    await handleUpdate({
      callback_query: {
        id,
        message: { chat: { id: chatId }, message_id: 41 },
        data,
      },
    });
  }

  assert.deepEqual(
    telegramClient.calls
      .filter((call) => call.method === 'editMessageText')
      .map((call) => call.args.slice(0, 2)),
    [
      [41, 'Выберите действие:'],
      [41, 'Выберите действие:'],
    ],
  );
});

test('rejects malformed callback data after acknowledging the authorized callback', async () => {
  const telegramClient = createTelegramClient();
  const handleUpdate = createHandler({ telegramClient });

  await handleUpdate({
    callback_query: {
      id: 'callback-id',
      message: { chat: { id: chatId }, message_id: 31 },
      data: 'calendar:month:2026-13',
    },
  });

  assert.deepEqual(telegramClient.calls, [
    { method: 'answerCallbackQuery', args: ['callback-id'] },
  ]);
});

test('rejects a second report request while another report is active', async () => {
  const telegramClient = createTelegramClient();
  const reportDates = [];
  let resolveReport;
  const reportPending = new Promise((resolve) => {
    resolveReport = resolve;
  });
  let markReportFinished;
  const reportFinished = new Promise((resolve) => {
    markReportFinished = resolve;
  });
  const handleUpdate = createHandler({
    telegramClient,
    now: () => new Date('2026-12-13T22:30:00.000Z'),
    reportService: {
      async runReport(date) {
        reportDates.push(date);
        await reportPending;
        markReportFinished();
      },
    },
  });

  await handleUpdate({ message: { chat: { id: chatId }, text: '/today' } });
  await handleUpdate({ message: { chat: { id: chatId }, text: '/yesterday' } });

  assert.deepEqual(reportDates, ['2026-12-14']);
  assert.deepEqual(telegramClient.calls, [
    {
      method: 'sendMessage',
      args: ['Отчёт уже формируется. Дождитесь завершения текущего запроса'],
    },
  ]);

  resolveReport();
  await reportFinished;
});
