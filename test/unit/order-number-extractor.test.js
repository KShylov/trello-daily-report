import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractOrderNumberDetails,
  extractOrderNumbers,
} from '../../src/services/order-number-extractor.js';

test('extracts and normalizes all seven existing formats', () => {
  const formats = new Map([
    ['ЗП4856', 'ЗП-4856'],
    ['ЗП 4568', 'ЗП-4568'],
    ['ЗП-4566', 'ЗП-4566'],
    ['НФ0000-4565', 'ЗП-4565'],
    ['НФ00004566', 'ЗП-4566'],
    ['НФ 00004566', 'ЗП-4566'],
    ['НФ0000 - 4565', 'ЗП-4565'],
  ]);

  for (const [format, normalized] of formats) {
    assert.deepEqual(extractOrderNumbers(format), [normalized]);
  }
});

test('recognizes new prefixes regardless of case', () => {
  assert.deepEqual(extractOrderNumbers('НФНФ-002967 нфнф 3008'), ['ЗП-2967', 'ЗП-3008']);
});

test('recognizes existing prefixes regardless of case', () => {
  assert.deepEqual(extractOrderNumbers('зп4856 ЗП4856 нф0000-4565 НФ0000-4565'), [
    'ЗП-4856',
    'ЗП-4565',
  ]);
});

test('normalizes digit lengths and removes separators from the digit part', () => {
  const examples = [
    ['НФНФ-002967', 'ЗП-2967'],
    ['нфнф 3008', 'ЗП-3008'],
    ['ЗП123456', 'ЗП-3456'],
    ['НФ 123', 'ЗП-0123'],
    ['НФНФ 8', 'ЗП-0008'],
    ['ЗП0008', 'ЗП-0008'],
  ];

  for (const [text, expected] of examples) {
    assert.deepEqual(extractOrderNumbers(text), [expected]);
  }
});

test('extracts multiple distinct numbers in order of appearance', () => {
  assert.deepEqual(extractOrderNumbers('ЗП4856, НФ00004566; ЗП 4568'), [
    'ЗП-4856',
    'ЗП-4566',
    'ЗП-4568',
  ]);
});

test('returns an empty array when ordinary text contains no order numbers', () => {
  assert.deepEqual(extractOrderNumbers('Обычный синтетический текст без номеров.'), []);
});

test('returns an empty array for an empty string', () => {
  assert.deepEqual(extractOrderNumbers(''), []);
});

test('deduplicates formats after normalization, keeping first occurrence order', () => {
  assert.deepEqual(
    extractOrderNumbers(
      'зп4856, ЗП 4856, Зп-4856, НФ00004856; нф0000-4565, НФ00004565, Нф0000 - 4565',
    ),
    ['ЗП-4856', 'ЗП-4565'],
  );
});

test('preserves leading zeroes in extracted numbers', () => {
  assert.deepEqual(extractOrderNumbers('ЗП0008; НФ 00004566'), ['ЗП-0008', 'ЗП-4566']);
});

test('allows alphabetic text immediately after every supported format', () => {
  const examples = [
    ['ЗП 2850лариса', 'ЗП-2850'],
    ['ЗП2850лариса', 'ЗП-2850'],
    ['ЗП-2850Иванова', 'ЗП-2850'],
    ['ЗП 2850 текст', 'ЗП-2850'],
    ['нф0000-4545лариса', 'ЗП-4545'],
    ['НФ00004566Иванова', 'ЗП-4566'],
    ['НФ 00004566текст', 'ЗП-4566'],
    ['НФ0000 - 4565данные', 'ЗП-4565'],
    ['НФНФ-002967текст', 'ЗП-2967'],
  ];

  for (const [text, expected] of examples) {
    assert.deepEqual(extractOrderNumbers(text), [expected]);
  }
});

test('uses all contiguous or separated digits before taking the last four', () => {
  const examples = [
    ['ЗП 28501', 'ЗП-8501'],
    ['ЗП 2850123', 'ЗП-0123'],
    ['ЗП28501лариса', 'ЗП-8501'],
    ['НФ0000-45451', 'ЗП-5451'],
    ['НФ0000-4545123', 'ЗП-5123'],
    ['НФ000045661текст', 'ЗП-5661'],
    ['НФ 000045661', 'ЗП-5661'],
    ['НФ0000 - 45651', 'ЗП-5651'],
  ];

  for (const [text, expected] of examples) {
    assert.deepEqual(extractOrderNumbers(text), [expected]);
  }
});

test('keeps strict prefix boundaries while allowing a letter suffix', () => {
  const text = 'АБЗП4856 -ЗП4856 9НФ0000-4565 ЗП4856_ НФ000045660';

  assert.deepEqual(extractOrderNumbers(text), ['ЗП-5660']);
});

test('preserves short-number metadata from the first canonical duplicate', () => {
  assert.deepEqual(extractOrderNumberDetails('НФ 123 ЗП-0123 ЗП12345'), [
    { orderNumber: 'ЗП-0123', isShort: true },
    { orderNumber: 'ЗП-2345', isShort: false },
  ]);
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
