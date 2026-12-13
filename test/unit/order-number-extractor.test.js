import assert from 'node:assert/strict';
import test from 'node:test';
import { extractOrderNumbers } from '../../src/services/order-number-extractor.js';

test('extracts all seven normative formats and preserves their original spelling', () => {
  const formats = [
    'ЗП4856',
    'ЗП 4568',
    'ЗП-4566',
    'НФ0000-4565',
    'НФ00004566',
    'НФ 00004566',
    'НФ0000 - 4565',
  ];

  for (const format of formats) {
    assert.deepEqual(extractOrderNumbers(format), [format]);
  }
});

test('recognizes lowercase and uppercase Cyrillic prefixes', () => {
  assert.deepEqual(extractOrderNumbers('зп4856 ЗП4856 нф0000-4565 НФ0000-4565'), [
    'зп4856',
    'нф0000-4565',
  ]);
});

test('extracts multiple distinct numbers in order of appearance', () => {
  assert.deepEqual(extractOrderNumbers('ЗП4856, НФ00004566; ЗП 4568'), [
    'ЗП4856',
    'НФ00004566',
    'ЗП 4568',
  ]);
});

test('returns an empty array when ordinary text contains no order numbers', () => {
  assert.deepEqual(extractOrderNumbers('Обычный синтетический текст без номеров.'), []);
});

test('returns an empty array for an empty string', () => {
  assert.deepEqual(extractOrderNumbers(''), []);
});

test('deduplicates equivalent formats case-insensitively and keeps the first spelling', () => {
  assert.deepEqual(
    extractOrderNumbers('зп4856, ЗП 4856, Зп-4856; нф0000-4565, НФ00004565, Нф0000 - 4565'),
    ['зп4856', 'нф0000-4565'],
  );
});

test('preserves leading zeroes in extracted numbers', () => {
  assert.deepEqual(extractOrderNumbers('НФ00004566; НФ0000-4565'), ['НФ00004566', 'НФ0000-4565']);
});

test('does not extract an order number embedded in a longer alphanumeric sequence', () => {
  const text = 'АБЗП4856 ЗП48560 ЗП-4566А 9НФ0000-4565 НФ000045660';

  assert.deepEqual(extractOrderNumbers(text), []);
});

test('rejects non-string input without including its value in the error', () => {
  for (const invalidInput of [null, undefined, 123, { text: 'ЗП4856' }, ['ЗП4856']]) {
    assert.throws(
      () => extractOrderNumbers(invalidInput),
      (error) => {
        assert.ok(error instanceof TypeError);
        assert.match(error.message, /text must be a string/);
        assert.doesNotMatch(error.message, /ЗП4856/);
        return true;
      },
    );
  }
});
