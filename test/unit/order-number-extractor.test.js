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

test('allows alphabetic text immediately after every complete normative format', () => {
  const examples = [
    ['ЗП 2850лариса', 'ЗП 2850'],
    ['ЗП2850лариса', 'ЗП2850'],
    ['ЗП-2850Иванова', 'ЗП-2850'],
    ['ЗП 2850 текст', 'ЗП 2850'],
    ['нф0000-4545лариса', 'нф0000-4545'],
    ['НФ00004566Иванова', 'НФ00004566'],
    ['НФ 00004566текст', 'НФ 00004566'],
    ['НФ0000 - 4565данные', 'НФ0000 - 4565'],
  ];

  for (const [text, expected] of examples) {
    assert.deepEqual(extractOrderNumbers(text), [expected]);
  }
});

test('does not extract partial matches when more digits follow a complete format', () => {
  const invalidNumbers = [
    'ЗП 28501',
    'ЗП 2850123',
    'ЗП28501лариса',
    'НФ0000-45451',
    'НФ0000-4545123',
    'НФ000045661текст',
    'НФ 000045661',
    'НФ0000 - 45651',
  ];

  for (const text of invalidNumbers) {
    assert.deepEqual(extractOrderNumbers(text), []);
  }
});

test('keeps strict prefix boundaries while allowing a letter suffix', () => {
  const text = 'АБЗП4856 ЗП48560 ЗП-4566А 9НФ0000-4565 НФ000045660';

  assert.deepEqual(extractOrderNumbers(text), ['ЗП-4566']);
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
