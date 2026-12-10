import assert from 'node:assert/strict';
import test from 'node:test';
import { TelegramClient } from '../../src/clients/telegram-client.js';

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
