import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadEnvironment } from '../../src/config/env.js';
import { validateConfig } from '../../src/config/validate.js';

const validEnvironment = {
  APP_ENV: 'development',
  REPORT_INVERT_ORDER_NUMBERS: 'true',
  TRELLO_API_KEY: 'test-trello-key',
  TRELLO_API_TOKEN: 'test-trello-token',
  TRELLO_BOARD_ID: 'test-board-id',
  TRELLO_LIST_ID: 'test-list-id',
  TELEGRAM_BOT_TOKEN: 'test-telegram-token',
  TELEGRAM_CHAT_ID: 'test-chat-id',
  REPORT_TIMEZONE: 'Europe/Kyiv',
  REPORT_CRON: '0 9 * * 1-5',
  DATABASE_PATH: './data/test.sqlite',
};

test('validateConfig maps required variables into grouped config', () => {
  const config = validateConfig(validEnvironment);

  assert.deepEqual(config, {
    report: {
      appEnv: 'development',
      invertOrderNumbers: true,
    },
    trello: {
      apiKey: 'test-trello-key',
      apiToken: 'test-trello-token',
      boardId: 'test-board-id',
      listId: 'test-list-id',
    },
    telegram: {
      botToken: 'test-telegram-token',
      chatId: 'test-chat-id',
    },
    scheduler: {
      timezone: 'Europe/Kyiv',
      cron: '0 9 * * 1-5',
    },
    database: {
      path: './data/test.sqlite',
    },
  });
});

test('validateConfig requires REPORT_INVERT_ORDER_NUMBERS for every APP_ENV', () => {
  for (const appEnv of ['development', 'testing', 'production']) {
    const environment = { ...validEnvironment, APP_ENV: appEnv };
    delete environment.REPORT_INVERT_ORDER_NUMBERS;

    assert.throws(
      () => validateConfig(environment),
      /REPORT_INVERT_ORDER_NUMBERS must be "true" or "false"/,
    );
  }
});

test('validateConfig reports all missing required variables', () => {
  assert.throws(
    () => validateConfig({}),
    (error) => {
      assert.match(error.message, /TRELLO_API_KEY/);
      assert.match(error.message, /APP_ENV/);
      assert.match(error.message, /TRELLO_LIST_ID/);
      assert.match(error.message, /TELEGRAM_BOT_TOKEN/);
      assert.match(error.message, /DATABASE_PATH/);
      return true;
    },
  );
});

test('validateConfig rejects each APP_ENV and inversion setting conflict', () => {
  const conflictingSettings = [
    { APP_ENV: 'development', REPORT_INVERT_ORDER_NUMBERS: 'false' },
    { APP_ENV: 'testing', REPORT_INVERT_ORDER_NUMBERS: 'false' },
    { APP_ENV: 'production', REPORT_INVERT_ORDER_NUMBERS: 'true' },
  ];

  for (const settings of conflictingSettings) {
    assert.throws(
      () => validateConfig({ ...validEnvironment, ...settings }),
      /APP_ENV and REPORT_INVERT_ORDER_NUMBERS must be consistent/,
    );
  }
});

test('validateConfig rejects unsupported APP_ENV values', () => {
  assert.throws(
    () => validateConfig({ ...validEnvironment, APP_ENV: 'staging' }),
    /APP_ENV must be development, testing, or production/,
  );
});

test('validateConfig rejects invalid REPORT_INVERT_ORDER_NUMBERS values', () => {
  for (const value of ['yes', 'TRUE', ' false ', true, false]) {
    assert.throws(
      () => validateConfig({ ...validEnvironment, REPORT_INVERT_ORDER_NUMBERS: value }),
      /REPORT_INVERT_ORDER_NUMBERS must be "true" or "false"/,
    );
  }
});

test('validateConfig rejects blank required strings without exposing values', () => {
  const environment = {
    ...validEnvironment,
    TRELLO_API_KEY: '   ',
    TELEGRAM_BOT_TOKEN: 'sensitive-test-token',
  };

  assert.throws(
    () => validateConfig(environment),
    (error) => {
      assert.match(error.message, /TRELLO_API_KEY must be a non-empty string/);
      assert.doesNotMatch(error.message, /sensitive-test-token/);
      return true;
    },
  );
});

test('validateConfig rejects each credential placeholder from .env.example', () => {
  const placeholders = {
    TRELLO_API_KEY: 'replace_with_trello_api_key',
    TRELLO_API_TOKEN: 'replace_with_trello_api_token',
    TRELLO_BOARD_ID: 'replace_with_trello_board_id',
    TELEGRAM_BOT_TOKEN: 'replace_with_telegram_bot_token',
    TELEGRAM_CHAT_ID: 'replace_with_telegram_chat_id',
  };

  for (const [name, placeholder] of Object.entries(placeholders)) {
    assert.throws(
      () => validateConfig({ ...validEnvironment, [name]: placeholder }),
      (error) => {
        assert.match(error.message, new RegExp(`${name} must not use the example placeholder`));
        assert.doesNotMatch(error.message, new RegExp(placeholder));
        return true;
      },
    );
  }
});

test('validateConfig rejects the TRELLO_LIST_ID placeholder without exposing its value', () => {
  const placeholder = 'replace_with_trello_list_id';

  assert.throws(
    () => validateConfig({ ...validEnvironment, TRELLO_LIST_ID: placeholder }),
    (error) => {
      assert.match(error.message, /TRELLO_LIST_ID must not use the example placeholder/);
      assert.ok(!error.message.includes(placeholder));
      return true;
    },
  );
});

test('validateConfig accepts arbitrary values that resemble a placeholder', () => {
  const config = validateConfig({
    ...validEnvironment,
    TRELLO_API_KEY: 'replace_with_custom_api_key',
  });

  assert.equal(config.trello.apiKey, 'replace_with_custom_api_key');
});

test('validateConfig rejects invalid time zones and cron expressions', () => {
  assert.throws(
    () =>
      validateConfig({
        ...validEnvironment,
        REPORT_TIMEZONE: 'Invalid/Timezone',
        REPORT_CRON: 'not a cron expression',
      }),
    (error) => {
      assert.match(error.message, /REPORT_TIMEZONE must be a valid IANA time zone/);
      assert.match(error.message, /REPORT_CRON must be a valid cron expression/);
      return true;
    },
  );
});

test('loadEnvironment allows a missing env file', () => {
  const temporaryDirectory = mkdtempSync(join(tmpdir(), 'trello-report-env-'));

  try {
    assert.doesNotThrow(() => loadEnvironment(join(temporaryDirectory, '.env')));
  } finally {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});

test('loadEnvironment reads an existing env file with process.loadEnvFile', () => {
  const temporaryDirectory = mkdtempSync(join(tmpdir(), 'trello-report-env-'));
  const envFilePath = join(temporaryDirectory, '.env');
  const variableName = 'TRELLO_DAILY_REPORT_CONFIG_TEST';
  const previousValue = process.env[variableName];

  try {
    delete process.env[variableName];
    writeFileSync(envFilePath, `${variableName}=loaded-from-file\n`);

    loadEnvironment(envFilePath);

    assert.equal(process.env[variableName], 'loaded-from-file');
  } finally {
    if (previousValue === undefined) {
      delete process.env[variableName];
    } else {
      process.env[variableName] = previousValue;
    }

    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});
