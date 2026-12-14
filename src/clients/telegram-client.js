const MAX_MESSAGE_LENGTH = 4096;
const TELEGRAM_HTML_TAG =
  /<\/?(?:b|strong|i|em|u|ins|s|strike|del|span|a|code|pre|blockquote|tg-emoji|tg-spoiler)\b(?:\s[^<>]*)?\s*\/?>/gi;
const HTML_ENTITY = /&(?:lt|gt|amp|quot|#\d+|#x[\da-f]+);/gi;
const NAMED_HTML_ENTITIES = {
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
  '&quot;': '"',
};

function decodeHtmlEntity(entity) {
  const namedEntity = NAMED_HTML_ENTITIES[entity.toLowerCase()];

  if (namedEntity) {
    return namedEntity;
  }

  const hexadecimal = entity.toLowerCase().startsWith('&#x');
  const codePoint = Number.parseInt(entity.slice(hexadecimal ? 3 : 2, -1), hexadecimal ? 16 : 10);

  if (Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff) {
    return String.fromCodePoint(codePoint);
  }

  return entity;
}

function getParsedMessageLength(text) {
  const parsedHtml = text.replace(TELEGRAM_HTML_TAG, (tag) => (/\/\s*>$/.test(tag) ? tag : ''));

  return parsedHtml.replace(HTML_ENTITY, decodeHtmlEntity).length;
}

function createMessagePayload(text, options) {
  if (typeof text !== 'string') {
    throw new TypeError('Telegram message text must be a string');
  }

  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('Telegram message options must be an object');
  }

  const { replyMarkup } = options;

  if (
    replyMarkup !== undefined &&
    (replyMarkup === null || typeof replyMarkup !== 'object' || Array.isArray(replyMarkup))
  ) {
    throw new TypeError('Telegram reply markup must be an object');
  }

  const parsedLength = getParsedMessageLength(text);

  if (parsedLength < 1 || parsedLength > MAX_MESSAGE_LENGTH) {
    throw new Error(`Telegram message must contain between 1 and ${MAX_MESSAGE_LENGTH} characters`);
  }

  const payload = {
    text,
    parse_mode: 'HTML',
  };

  if (replyMarkup !== undefined) {
    payload.reply_markup = replyMarkup;
  }

  return payload;
}

export class TelegramClient {
  #botToken;
  #chatId;
  #fetch;

  constructor(config, fetchImplementation = globalThis.fetch) {
    const telegramConfig = config?.telegram;

    if (
      typeof telegramConfig?.botToken !== 'string' ||
      telegramConfig.botToken.trim() === '' ||
      typeof telegramConfig.chatId !== 'string' ||
      telegramConfig.chatId.trim() === ''
    ) {
      throw new Error(
        'TelegramClient requires config.telegram.botToken and config.telegram.chatId',
      );
    }

    if (typeof fetchImplementation !== 'function') {
      throw new Error('TelegramClient requires a fetch implementation');
    }

    this.#botToken = telegramConfig.botToken;
    this.#chatId = telegramConfig.chatId;
    this.#fetch = fetchImplementation;
  }

  async #request(methodName, { httpMethod = 'POST', body, query, signal } = {}) {
    const url = new URL(`https://api.telegram.org/bot${this.#botToken}/${methodName}`);

    if (query) {
      for (const [name, value] of Object.entries(query)) {
        if (value !== undefined) {
          url.searchParams.set(name, String(value));
        }
      }
    }

    const options = { method: httpMethod };

    if (httpMethod === 'POST') {
      options.headers = { 'content-type': 'application/json' };
      options.body = JSON.stringify(body);
    }

    if (signal) {
      options.signal = signal;
    }

    let response;

    try {
      response = await this.#fetch(url.toString(), options);
    } catch {
      if (signal?.aborted) {
        const error = new Error('Telegram request was aborted');
        error.name = 'AbortError';
        throw error;
      }

      throw new Error('Telegram request failed due to a network error');
    }

    if (!response.ok) {
      throw new Error(`Telegram request failed with HTTP status ${response.status}`);
    }

    let result;

    try {
      result = await response.json();
    } catch {
      throw new Error('Telegram returned an invalid JSON response');
    }

    if (result?.ok !== true) {
      const errorCode = Number.isInteger(result?.error_code)
        ? ` (error code ${result.error_code})`
        : '';
      throw new Error(`Telegram API rejected the request${errorCode}`);
    }

    return result.result;
  }

  async sendMessage(text, options = {}) {
    const body = {
      chat_id: this.#chatId,
      ...createMessagePayload(text, options),
    };

    const result = await this.#request('sendMessage', { body });

    if (!result || typeof result !== 'object' || Array.isArray(result)) {
      throw new Error('Telegram returned an invalid success response');
    }

    return result;
  }

  async editMessageText(messageId, text, options = {}) {
    if (!Number.isSafeInteger(messageId) || messageId < 1) {
      throw new TypeError('Telegram message ID must be a positive safe integer');
    }

    const body = {
      chat_id: this.#chatId,
      message_id: messageId,
      ...createMessagePayload(text, options),
    };
    const result = await this.#request('editMessageText', { body });

    if (result !== true && (!result || typeof result !== 'object' || Array.isArray(result))) {
      throw new Error('Telegram returned an invalid success response');
    }

    return result;
  }

  async getUpdates({ offset, timeout = 30, signal } = {}) {
    if (offset !== undefined && (!Number.isSafeInteger(offset) || offset < 0)) {
      throw new TypeError('Telegram update offset must be a non-negative safe integer');
    }

    if (!Number.isInteger(timeout) || timeout < 0) {
      throw new TypeError('Telegram polling timeout must be a non-negative integer');
    }

    const updates = await this.#request('getUpdates', {
      httpMethod: 'GET',
      query: { offset, timeout },
      signal,
    });

    if (!Array.isArray(updates)) {
      throw new Error('Telegram returned an invalid updates response');
    }

    return updates;
  }

  async answerCallbackQuery(callbackQueryId) {
    if (typeof callbackQueryId !== 'string' || callbackQueryId.trim() === '') {
      throw new TypeError('Telegram callback query ID must be a non-empty string');
    }

    const result = await this.#request('answerCallbackQuery', {
      body: { callback_query_id: callbackQueryId },
    });

    if (result !== true) {
      throw new Error('Telegram returned an invalid callback response');
    }
  }
}
