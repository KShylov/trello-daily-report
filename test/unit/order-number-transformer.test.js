import assert from 'node:assert/strict';
import test from 'node:test';
import { transformOrderNumber } from '../../src/services/order-number-transformer.js';

const developmentPolicy = {
  appEnv: 'development',
  invertOrderNumbers: true,
};

test('transforms all seven normative order number formats', () => {
  const examples = [
    ['ЗП4856', 'ЗП6584'],
    ['ЗП 4568', 'ЗП 8654'],
    ['ЗП-4566', 'ЗП-6654'],
    ['НФ0000-4565', 'НФ5654-0000'],
    ['НФ00004566', 'НФ66540000'],
    ['НФ 00004566', 'НФ 66540000'],
    ['НФ0000 - 4565', 'НФ5654 - 0000'],
  ];

  for (const [orderNumber, expected] of examples) {
    assert.equal(transformOrderNumber(orderNumber, developmentPolicy), expected);
  }
});

test('inverts order numbers in development mode when inversion is enabled', () => {
  assert.equal(
    transformOrderNumber('ЗП4856', { appEnv: 'development', invertOrderNumbers: true }),
    'ЗП6584',
  );
});

test('inverts order numbers in testing mode', () => {
  assert.equal(
    transformOrderNumber('ЗП4856', { appEnv: 'testing', invertOrderNumbers: true }),
    'ЗП6584',
  );
});

test('returns the original order number in production mode', () => {
  const orderNumber = 'ЗП4856';

  assert.equal(
    transformOrderNumber(orderNumber, { appEnv: 'production', invertOrderNumbers: false }),
    orderNumber,
  );
});

test('preserves leading zeroes', () => {
  assert.equal(transformOrderNumber('НФ00004566', developmentPolicy), 'НФ66540000');
  assert.equal(transformOrderNumber('НФ0000-4565', developmentPolicy), 'НФ5654-0000');
});

test('does not modify the source string', () => {
  const orderNumber = 'НФ0000 - 4565';

  transformOrderNumber(orderNumber, developmentPolicy);

  assert.equal(orderNumber, 'НФ0000 - 4565');
});

test('returns an empty string for an empty string', () => {
  assert.equal(transformOrderNumber('', developmentPolicy), '');
});

test('rejects a missing report policy', () => {
  assert.throws(
    () => transformOrderNumber('ЗП4856'),
    /reportPolicy must include a boolean invertOrderNumbers/,
  );
});

test('rejects report policies without a boolean inversion setting', () => {
  const invalidPolicies = [null, [], 'policy', {}, { invertOrderNumbers: 'true' }];

  for (const reportPolicy of invalidPolicies) {
    assert.throws(
      () => transformOrderNumber('ЗП4856', reportPolicy),
      /reportPolicy must include a boolean invertOrderNumbers/,
    );
  }
});

test('rejects non-string input without including its value in the error', () => {
  for (const invalidInput of [null, undefined, 123, { orderNumber: 'ЗП4856' }, ['ЗП4856']]) {
    assert.throws(
      () => transformOrderNumber(invalidInput, developmentPolicy),
      (error) => {
        assert.ok(error instanceof TypeError);
        assert.match(error.message, /orderNumber must be a string/);
        assert.doesNotMatch(error.message, /ЗП4856/);
        return true;
      },
    );
  }
});

test('has no external side effects and returns the same result for repeated calls', () => {
  const orderNumber = 'ЗП4856';

  assert.equal(transformOrderNumber(orderNumber, developmentPolicy), 'ЗП6584');
  assert.equal(transformOrderNumber(orderNumber, developmentPolicy), 'ЗП6584');
  assert.equal(orderNumber, 'ЗП4856');
});
