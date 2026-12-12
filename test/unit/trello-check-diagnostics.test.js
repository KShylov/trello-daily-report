import assert from 'node:assert/strict';
import test from 'node:test';
import { formatSafeTrelloCheckError } from '../../scripts/trello-check-diagnostics.js';

test('diagnostic reports configuration stage without exposing exception content', () => {
  const error = new Error('synthetic token, card title, and personal data');
  const output = formatSafeTrelloCheckError('configuration', error);

  assert.match(output, /этап: загрузка конфигурации/);
  assert.match(output, /категория: ошибка конфигурации/);
  assert.doesNotMatch(output, /synthetic token|card title|personal data/);
});

test('diagnostic categorizes argument parsing and output failures', () => {
  const argumentError = new TypeError('untrusted argument');
  const outputError = new Error('untrusted output detail');

  assert.match(
    formatSafeTrelloCheckError('arguments', argumentError),
    /этап: разбор аргументов; категория: недопустимые аргументы/,
  );
  assert.match(
    formatSafeTrelloCheckError('output', outputError),
    /этап: вывод диагностического результата; категория: ошибка вывода результата/,
  );
  assert.doesNotMatch(formatSafeTrelloCheckError('output', outputError), /untrusted output detail/);
});

test('diagnostic includes the HTTP status and safe internal code only', () => {
  const error = new Error('secret and response body');
  error.code = 'TRELLO_HTTP_ERROR';
  error.status = 403;
  const output = formatSafeTrelloCheckError('cards', error);

  assert.match(output, /этап: получение карточек из Trello/);
  assert.match(output, /категория: HTTP ошибка/);
  assert.match(output, /код: TRELLO_HTTP_ERROR/);
  assert.match(output, /HTTP status: 403/);
  assert.doesNotMatch(output, /secret|response body/);
});

test('diagnostic reports only the safe card index and field for validation errors', () => {
  const error = new Error('synthetic sensitive value');
  error.code = 'TRELLO_INVALID_CARD';
  error.cardIndex = 2;
  error.field = 'dueComplete';
  const output = formatSafeTrelloCheckError('cards', error);

  assert.match(output, /этап: валидация карточек/);
  assert.match(output, /категория: ошибка валидации карточки/);
  assert.match(output, /код: TRELLO_INVALID_CARD/);
  assert.match(output, /индекс карточки: 2/);
  assert.match(output, /поле: dueComplete/);
  assert.doesNotMatch(output, /synthetic sensitive value/);
});

test('diagnostic omits unrecognized codes, unsafe status values, and exception messages', () => {
  const error = new Error('token, URL, and card data');
  error.code = 'UNTRUSTED_ERROR_CODE';
  error.status = '403';
  const output = formatSafeTrelloCheckError('cards', error);

  assert.match(output, /этап: получение карточек из Trello/);
  assert.match(output, /категория: ошибка получения карточек/);
  assert.doesNotMatch(output, /UNTRUSTED_ERROR_CODE|403|token|URL|card data/);
});

test('diagnostic maps API parsing and filtering failures to their own stages', () => {
  const responseError = Object.assign(new Error('untrusted body'), {
    code: 'TRELLO_INVALID_JSON',
  });
  const filterError = Object.assign(new Error('untrusted value'), {
    code: 'TRELLO_FILTER_ERROR',
  });

  assert.match(
    formatSafeTrelloCheckError('cards', responseError),
    /этап: разбор ответа API; категория: некорректный JSON ответа API/,
  );
  assert.match(
    formatSafeTrelloCheckError('cards', filterError),
    /этап: применение фильтров; категория: ошибка применения фильтров/,
  );
});
