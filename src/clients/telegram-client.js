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

  async sendMessage(text) {
    if (typeof text !== 'string') {
      throw new TypeError('Telegram message text must be a string');
    }

    const parsedLength = getParsedMessageLength(text);

    if (parsedLength < 1 || parsedLength > MAX_MESSAGE_LENGTH) {
      throw new Error(
        `Telegram message must contain between 1 and ${MAX_MESSAGE_LENGTH} characters`,
      );
    }

    const url = `https://api.telegram.org/bot${this.#botToken}/sendMessage`;
    let response;

    try {
      response = await this.#fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          chat_id: this.#chatId,
          text,
          parse_mode: 'HTML',
        }),
      });
    } catch {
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

    if (!result.result || typeof result.result !== 'object') {
      throw new Error('Telegram returned an invalid success response');
    }

    return result.result;
  }
}
