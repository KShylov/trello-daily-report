import assert from 'node:assert/strict';
import test from 'node:test';
import { TelegramClient } from '../../src/clients/telegram-client.js';
import { formatTelegramReport } from '../../src/services/telegram-report-formatter.js';

const config = {
  telegram: {
    botToken: 'test-secret-bot-token',
    chatId: 'test-chat-id',
  },
};

function createResponse({ ok = true, status = 200, body }) {
  return {
    ok,
    status,
    json: async () => body,
  };
}

test('sendMessage sends a message and returns the Telegram result', async () => {
  const messageResult = { message_id: 42, text: 'Hello' };
  const client = new TelegramClient(config, async () =>
    createResponse({ body: { ok: true, result: messageResult } }),
  );

  assert.deepEqual(await client.sendMessage('Hello'), messageResult);
});

test('sendMessage sends short-order warning markup as Telegram HTML', async () => {
  let requestBody;
  const client = new TelegramClient(config, async (url, options) => {
    requestBody = JSON.parse(options.body);
    return createResponse({ body: { ok: true, result: { message_id: 1 } } });
  });
  const message = formatTelegramReport({
    reportDate: '2026-12-10',
    orderNumbers: ['ЗП-0123', 'ЗП-4856'],
    shortOrderNumberIndexes: [0],
    hasCardsWithoutOrderNumbers: false,
  });

  await client.sendMessage(message);

  assert.equal(requestBody.parse_mode, 'HTML');
  assert.match(requestBody.text, /⚠️ <b>ЗП-0123<\/b>/);
  assert.match(requestBody.text, /• Заказ № ЗП-4856/);
});

test('sendMessage includes inline reply markup when supplied', async () => {
  let requestBody;
  const client = new TelegramClient(config, async (url, options) => {
    requestBody = JSON.parse(options.body);
    return createResponse({ body: { ok: true, result: { message_id: 1 } } });
  });
  const replyMarkup = {
    inline_keyboard: [[{ text: 'Сформировать отчёт', callback_data: 'report:start' }]],
  };

  await client.sendMessage('Choose an action', { replyMarkup });

  assert.deepEqual(requestBody.reply_markup, replyMarkup);
});

test('editMessageText updates an existing message with inline reply markup', async () => {
  let request;
  const client = new TelegramClient(config, async (url, options) => {
    request = { url: new URL(url), body: JSON.parse(options.body) };
    return createResponse({ body: { ok: true, result: { message_id: 17 } } });
  });
  const replyMarkup = {
    inline_keyboard: [[{ text: 'Следующий ›', callback_data: 'calendar:month:2027-01' }]],
  };

  await client.editMessageText(17, 'Декабрь 2026', { replyMarkup });

  assert.equal(request.url.pathname.endsWith('/editMessageText'), true);
  assert.deepEqual(request.body, {
    chat_id: 'test-chat-id',
    message_id: 17,
    text: 'Декабрь 2026',
    parse_mode: 'HTML',
    reply_markup: replyMarkup,
  });
});

test('sendMessage reports HTTP errors without exposing the bot token or URL', async () => {
  const client = new TelegramClient(config, async () => createResponse({ ok: false, status: 503 }));

  await assert.rejects(client.sendMessage('Hello'), (error) => {
    assert.match(error.message, /HTTP status 503/);
    assert.doesNotMatch(error.message, /test-secret-bot-token/);
    assert.doesNotMatch(error.message, /https?:\/\//);
    return true;
  });
});

test('sendMessage reports Telegram API errors without exposing response details', async () => {
  const client = new TelegramClient(config, async () =>
    createResponse({
      body: {
        ok: false,
        error_code: 400,
        description: 'Rejected test-secret-bot-token',
      },
    }),
  );

  await assert.rejects(client.sendMessage('Hello'), (error) => {
    assert.match(error.message, /Telegram API rejected the request \(error code 400\)/);
    assert.doesNotMatch(error.message, /test-secret-bot-token/);
    return true;
  });
});

test('sendMessage rejects a malformed Telegram success response', async () => {
  const client = new TelegramClient(config, async () => createResponse({ body: { ok: true } }));

  await assert.rejects(client.sendMessage('Hello'), /invalid success response/);
});

test('sendMessage wraps network errors without exposing their URL or token', async () => {
  const client = new TelegramClient(config, async () => {
    throw new Error('fetch failed: https://api.telegram.org/bottest-secret-bot-token/sendMessage');
  });

  await assert.rejects(client.sendMessage('Hello'), (error) => {
    assert.match(error.message, /network error/);
    assert.doesNotMatch(error.message, /test-secret-bot-token/);
    assert.doesNotMatch(error.message, /https?:\/\//);
    return true;
  });
});

test('sendMessage accepts a message at the 4096-character limit', async () => {
  let requestBody;
  const client = new TelegramClient(config, async (url, options) => {
    requestBody = JSON.parse(options.body);
    return createResponse({ body: { ok: true, result: { message_id: 1 } } });
  });
  const text = 'a'.repeat(4096);

  await client.sendMessage(text);

  assert.equal(requestBody.text, text);
});

test('sendMessage rejects 4097 characters without truncating or calling fetch', async () => {
  let fetchCalled = false;
  const client = new TelegramClient(config, async () => {
    fetchCalled = true;
    return createResponse({ body: { ok: true, result: { message_id: 1 } } });
  });

  await assert.rejects(client.sendMessage('a'.repeat(4097)), /between 1 and 4096 characters/);
  assert.equal(fetchCalled, false);
});

test('sendMessage counts HTML entities after parsing and sends the expected request body', async () => {
  let request;
  const client = new TelegramClient(config, async (url, options) => {
    request = { url, options };
    return createResponse({ body: { ok: true, result: { message_id: 1 } } });
  });
  const text = `<b>${'&amp;'.repeat(4096)}</b>`;

  await client.sendMessage(text);

  assert.match(request.url, /\/sendMessage$/);
  assert.equal(request.options.method, 'POST');
  assert.equal(request.options.headers['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(request.options.body), {
    chat_id: 'test-chat-id',
    text,
    parse_mode: 'HTML',
  });
});

test('sendMessage decodes named, decimal, and hexadecimal HTML entities for length checks', async () => {
  let fetchCalled = false;
  const client = new TelegramClient(config, async () => {
    fetchCalled = true;
    return createResponse({ body: { ok: true, result: { message_id: 1 } } });
  });
  const entities = '&lt;&gt;&amp;&quot;&#60;&#62;&#38;&#34;&#x3c;&#x3e;&#x26;&#x22;';
  const text = `${entities}${'a'.repeat(4084)}`;

  await client.sendMessage(text);

  assert.equal(fetchCalled, true);
});

test('sendMessage excludes Telegram HTML tags, including tg-spoiler, from message length', async () => {
  let requestBody;
  const client = new TelegramClient(config, async (url, options) => {
    requestBody = JSON.parse(options.body);
    return createResponse({ body: { ok: true, result: { message_id: 1 } } });
  });
  const text = `<b>${'a'.repeat(2048)}</b><tg-spoiler>${'b'.repeat(2048)}</tg-spoiler>`;

  await client.sendMessage(text);

  assert.equal(requestBody.text, text);
});

test('sendMessage does not treat self-closing tags as Telegram HTML tags', async () => {
  let fetchCalled = false;
  const client = new TelegramClient(config, async () => {
    fetchCalled = true;
    return createResponse({ body: { ok: true, result: { message_id: 1 } } });
  });
  const text = `<b/>${'a'.repeat(4093)}`;

  await assert.rejects(client.sendMessage(text), /between 1 and 4096 characters/);
  assert.equal(fetchCalled, false);
});

test('sendMessage preserves Unicode and emoji text within the Telegram limit', async () => {
  let requestBody;
  const client = new TelegramClient(config, async (url, options) => {
    requestBody = JSON.parse(options.body);
    return createResponse({ body: { ok: true, result: { message_id: 1 } } });
  });
  const text = `${'я'.repeat(4094)}🌍`;

  await client.sendMessage(text);

  assert.equal(text.length, 4096);
  assert.equal(requestBody.text, text);
});

test('sendMessage counts an emoji as two UTF-16 code units for the message limit', async () => {
  let fetchCalled = false;
  const client = new TelegramClient(config, async () => {
    fetchCalled = true;
    return createResponse({ body: { ok: true, result: { message_id: 1 } } });
  });
  const text = `${'я'.repeat(4095)}🌍`;

  await assert.rejects(client.sendMessage(text), /between 1 and 4096 characters/);
  assert.equal(fetchCalled, false);
});

test('getUpdates sends an offset and timeout using GET and returns updates', async () => {
  let request;
  const updates = [{ update_id: 7 }];
  const client = new TelegramClient(config, async (url, options) => {
    request = { url: new URL(url), options };
    return createResponse({ body: { ok: true, result: updates } });
  });
  const controller = new AbortController();

  assert.deepEqual(
    await client.getUpdates({ offset: 8, timeout: 30, signal: controller.signal }),
    updates,
  );
  assert.equal(request.url.pathname.endsWith('/getUpdates'), true);
  assert.equal(request.url.searchParams.get('offset'), '8');
  assert.equal(request.url.searchParams.get('timeout'), '30');
  assert.equal(request.options.method, 'GET');
  assert.equal(request.options.signal, controller.signal);
});

test('getUpdates rejects malformed results and invalid polling parameters', async () => {
  const client = new TelegramClient(config, async () =>
    createResponse({ body: { ok: true, result: {} } }),
  );

  await assert.rejects(client.getUpdates(), /invalid updates response/);
  await assert.rejects(client.getUpdates({ offset: -1 }), /offset must be/);
  await assert.rejects(client.getUpdates({ timeout: 1.5 }), /timeout must be/);
});

test('answerCallbackQuery acknowledges a callback without exposing its ID', async () => {
  let request;
  const client = new TelegramClient(config, async (url, options) => {
    request = { url: new URL(url), body: JSON.parse(options.body) };
    return createResponse({ body: { ok: true, result: true } });
  });

  await client.answerCallbackQuery('callback-query-id');

  assert.equal(request.url.pathname.endsWith('/answerCallbackQuery'), true);
  assert.deepEqual(request.body, { callback_query_id: 'callback-query-id' });
});
