import cron from 'node-cron';
import moment from 'moment-timezone';

const EXAMPLE_PLACEHOLDERS = {
  TRELLO_API_KEY: 'replace_with_trello_api_key',
  TRELLO_API_TOKEN: 'replace_with_trello_api_token',
  TRELLO_BOARD_ID: 'replace_with_trello_board_id',
  TRELLO_LIST_ID: 'replace_with_trello_list_id',
  TELEGRAM_BOT_TOKEN: 'replace_with_telegram_bot_token',
  TELEGRAM_CHAT_ID: 'replace_with_telegram_chat_id',
};
const APP_ENVIRONMENTS = ['development', 'testing', 'production'];

function readRequiredString(environment, name, issues) {
  const value = environment[name];

  if (typeof value !== 'string' || value.trim() === '') {
    issues.push(`${name} must be a non-empty string`);
    return undefined;
  }

  const normalizedValue = value.trim();

  if (normalizedValue === EXAMPLE_PLACEHOLDERS[name]) {
    issues.push(`${name} must not use the example placeholder`);
    return undefined;
  }

  return normalizedValue;
}

function readBoolean(environment, name, issues) {
  const value = environment[name];

  if (value === undefined) {
    issues.push(`${name} must be "true" or "false"`);
    return undefined;
  }

  if (value === 'true') {
    return true;
  }

  if (value === 'false') {
    return false;
  }

  issues.push(`${name} must be "true" or "false"`);
  return undefined;
}

export function validateConfig(environment = process.env) {
  const issues = [];
  const appEnv = readRequiredString(environment, 'APP_ENV', issues);
  const invertOrderNumbers = readBoolean(environment, 'REPORT_INVERT_ORDER_NUMBERS', issues);
  const trelloApiKey = readRequiredString(environment, 'TRELLO_API_KEY', issues);
  const trelloApiToken = readRequiredString(environment, 'TRELLO_API_TOKEN', issues);
  const trelloBoardId = readRequiredString(environment, 'TRELLO_BOARD_ID', issues);
  const trelloListId = readRequiredString(environment, 'TRELLO_LIST_ID', issues);
  const telegramBotToken = readRequiredString(environment, 'TELEGRAM_BOT_TOKEN', issues);
  const telegramChatId = readRequiredString(environment, 'TELEGRAM_CHAT_ID', issues);
  const reportTimezone = readRequiredString(environment, 'REPORT_TIMEZONE', issues);
  const reportCron = readRequiredString(environment, 'REPORT_CRON', issues);
  const databasePath = readRequiredString(environment, 'DATABASE_PATH', issues);

  if (appEnv && !APP_ENVIRONMENTS.includes(appEnv)) {
    issues.push('APP_ENV must be development, testing, or production');
  }

  if (
    APP_ENVIRONMENTS.includes(appEnv) &&
    typeof invertOrderNumbers === 'boolean' &&
    invertOrderNumbers !== (appEnv !== 'production')
  ) {
    issues.push('APP_ENV and REPORT_INVERT_ORDER_NUMBERS must be consistent');
  }

  if (reportTimezone && !moment.tz.zone(reportTimezone)) {
    issues.push('REPORT_TIMEZONE must be a valid IANA time zone');
  }

  if (reportCron && !cron.validate(reportCron)) {
    issues.push('REPORT_CRON must be a valid cron expression');
  }

  if (issues.length > 0) {
    throw new Error(`Invalid environment configuration:\n- ${issues.join('\n- ')}`);
  }

  return {
    report: {
      appEnv,
      invertOrderNumbers,
    },
    trello: {
      apiKey: trelloApiKey,
      apiToken: trelloApiToken,
      boardId: trelloBoardId,
      listId: trelloListId,
    },
    telegram: {
      botToken: telegramBotToken,
      chatId: telegramChatId,
    },
    scheduler: {
      timezone: reportTimezone,
      cron: reportCron,
    },
    database: {
      path: databasePath,
    },
  };
}
