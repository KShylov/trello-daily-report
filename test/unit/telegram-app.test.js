import assert from 'node:assert/strict';
import test from 'node:test';
import { createTelegramApplication } from '../../src/app.js';

function createResponse(body) {
  return {
    ok: true,
    async json() {
      return body;
    },
  };
}

test('wires Telegram date selection through the existing report services', async () => {
  const chatId = '-100123456789';
  const update = {
    update_id: 70,
    callback_query: {
      id: 'synthetic-callback-id',
      message: { message_id: 17, chat: { id: chatId } },
      data: 'calendar:day:2026-12-14',
    },
  };
  const card = {
    id: 'synthetic-card-id',
    closed: false,
    name: 'ЗП4856',
    desc: '',
    due: '2026-12-14T10:00:00.000Z',
    start: null,
    dueComplete: false,
    dateCompleted: null,
    idList: 'synthetic-list-id',
  };
  const requests = [];
  const warnings = [];
  let pollingRequestCount = 0;
  let resolveReportMessage;
  const reportMessage = new Promise((resolve) => {
    resolveReportMessage = resolve;
  });
  let resolveSendResponse;
  const sendResponse = new Promise((resolve) => {
    resolveSendResponse = resolve;
  });
  const fetchImplementation = async (input, options) => {
    const url = new URL(input);
    requests.push({ url, options });

    if (url.pathname.endsWith('/getUpdates')) {
      pollingRequestCount += 1;

      if (pollingRequestCount === 1) {
        return createResponse({ ok: true, result: [update] });
      }

      return new Promise((resolve, reject) => {
        options.signal.addEventListener(
          'abort',
          () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          },
          { once: true },
        );
      });
    }

    if (url.pathname.endsWith('/cards')) {
      return createResponse([card]);
    }

    if (url.pathname.endsWith('/answerCallbackQuery')) {
      return createResponse({ ok: true, result: true });
    }

    if (url.pathname.endsWith('/sendMessage')) {
      const body = JSON.parse(options.body);
      resolveReportMessage(body);
      return sendResponse;
    }

    throw new Error('Unexpected mocked API request');
  };
  const config = {
    trello: {
      apiKey: 'synthetic-api-key',
      apiToken: 'synthetic-api-token',
      listId: 'synthetic-list-id',
    },
    report: { appEnv: 'development', invertOrderNumbers: true },
    telegram: { botToken: 'synthetic-bot-token', chatId },
  };
  const application = createTelegramApplication({
    config,
    logger: {
      warn(entry) {
        warnings.push(entry);
      },
    },
    fetchImplementation,
  });

  const polling = application.start();
  const sentMessage = await reportMessage;

  assert.deepEqual(warnings, []);
  assert.equal(sentMessage.chat_id, chatId);
  assert.match(sentMessage.text, /2026-12-14/);
  assert.match(sentMessage.text, /ЗП-6584/);
  assert.equal(
    requests.some((request) => request.url.pathname === '/1/lists/synthetic-list-id/cards'),
    true,
  );
  assert.equal(
    requests.some((request) => request.url.pathname.endsWith('/sendMessage')),
    true,
  );

  let stopFinished = false;
  const stopping = application.stop().then(() => {
    stopFinished = true;
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(stopFinished, false);

  resolveSendResponse(createResponse({ ok: true, result: { message_id: 18 } }));
  await stopping;
  await polling;
});
