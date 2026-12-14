import {
  createCalendar,
  getCurrentKyivMonth,
  getTodayInKyiv,
  getYesterdayInKyiv,
  parseCalendarCallbackData,
} from './calendar.js';

const MENU_TEXT = 'Выберите действие:';
const HELP_TEXT = [
  'Доступные команды:',
  '/start — открыть главное меню',
  '/menu — открыть главное меню',
  '/report — выбрать дату отчёта',
  '/today — выбрать сегодня',
  '/yesterday — выбрать вчера',
  '/cancel — отменить и открыть меню',
  '/help — показать справку',
].join('\n');
const REPORT_BUSY_TEXT = 'Отчёт уже формируется. Дождитесь завершения текущего запроса';
const REPORT_FAILURE_TEXT = 'Не удалось сформировать отчёт. Попробуйте запросить его повторно';

function isAuthorizedChat(chatId, allowedChatId) {
  if ((typeof chatId !== 'number' || !Number.isSafeInteger(chatId)) && typeof chatId !== 'string') {
    return false;
  }

  return String(chatId) === allowedChatId;
}

function getCommand(text) {
  const firstWord = text.trim().split(/\s+/, 1)[0];
  return firstWord.split('@', 1)[0].toLowerCase();
}

export function createTelegramUpdateHandler({
  telegramClient,
  reportService,
  logger,
  chatId,
  now = () => new Date(),
}) {
  if (
    !telegramClient ||
    typeof telegramClient.sendMessage !== 'function' ||
    typeof telegramClient.answerCallbackQuery !== 'function' ||
    typeof telegramClient.editMessageText !== 'function'
  ) {
    throw new TypeError('Telegram update handler requires a Telegram client');
  }

  if (typeof reportService?.runReport !== 'function') {
    throw new TypeError('Telegram update handler requires a report service');
  }

  if (!logger || typeof logger.warn !== 'function') {
    throw new TypeError('Telegram update handler requires a logger');
  }

  if (typeof chatId !== 'string' || chatId.trim() === '') {
    throw new TypeError('Telegram update handler requires a chat ID');
  }

  if (typeof now !== 'function') {
    throw new TypeError('Telegram update handler requires a clock function');
  }

  async function sendOrEdit(messageId, text, options) {
    if (Number.isSafeInteger(messageId) && messageId > 0) {
      await telegramClient.editMessageText(messageId, text, options);
      return;
    }

    await telegramClient.sendMessage(text, options);
  }

  async function showMainMenu(messageId) {
    await sendOrEdit(messageId, MENU_TEXT, {
      replyMarkup: {
        inline_keyboard: [[{ text: 'Сформировать отчёт', callback_data: 'report:start' }]],
      },
    });
  }

  async function showCalendar(month, messageId) {
    const calendar = createCalendar(month);

    await sendOrEdit(messageId, calendar.text, {
      replyMarkup: calendar.replyMarkup,
    });
  }

  async function executeReport(reportDate) {
    try {
      await reportService.runReport(reportDate);
    } catch {
      logger.warn({ event: 'telegram_report_failed' });

      try {
        await telegramClient.sendMessage(REPORT_FAILURE_TEXT);
      } catch {
        logger.warn({ event: 'telegram_report_failure_notification_failed' });
      }
    } finally {
      reportInProgress = false;
    }
  }

  let reportInProgress = false;
  let reportPromise;

  async function requestReport(reportDate) {
    if (reportInProgress) {
      try {
        await telegramClient.sendMessage(REPORT_BUSY_TEXT);
      } catch {
        logger.warn({ event: 'telegram_report_busy_notification_failed' });
      }

      return;
    }

    reportInProgress = true;
    reportPromise = executeReport(reportDate);
    void reportPromise;
  }

  async function handleTelegramUpdate(update) {
    if (!update || typeof update !== 'object' || Array.isArray(update)) {
      return;
    }

    const message = update.message;

    if (message && typeof message === 'object') {
      if (!isAuthorizedChat(message.chat?.id, chatId)) {
        return;
      }

      if (typeof message.text !== 'string') {
        return;
      }

      const command = getCommand(message.text);

      if (command === '/start' || command === '/menu') {
        await showMainMenu();
      } else if (command === '/report') {
        await showCalendar(getCurrentKyivMonth(now()));
      } else if (command === '/today') {
        await requestReport(getTodayInKyiv(now()));
      } else if (command === '/yesterday') {
        await requestReport(getYesterdayInKyiv(now()));
      } else if (command === '/cancel') {
        await showMainMenu();
      } else if (command === '/help') {
        await telegramClient.sendMessage(HELP_TEXT);
      }

      return;
    }

    const callbackQuery = update.callback_query;

    if (!callbackQuery || typeof callbackQuery !== 'object') {
      return;
    }

    if (!isAuthorizedChat(callbackQuery.message?.chat?.id, chatId)) {
      return;
    }

    if (typeof callbackQuery.id !== 'string' || callbackQuery.id.trim() === '') {
      return;
    }

    await telegramClient.answerCallbackQuery(callbackQuery.id);

    const callback = parseCalendarCallbackData(callbackQuery.data);

    if (!callback) {
      return;
    }

    const messageId = callbackQuery.message?.message_id;

    if (callback.action === 'open' || callback.action === 'choose') {
      await showCalendar(getCurrentKyivMonth(now()), messageId);
    } else if (callback.action === 'month') {
      await showCalendar(callback.month, messageId);
    } else if (callback.action === 'date') {
      await requestReport(callback.date);
    } else if (callback.action === 'today') {
      await requestReport(getTodayInKyiv(now()));
    } else if (callback.action === 'yesterday') {
      await requestReport(getYesterdayInKyiv(now()));
    } else if (callback.action === 'cancel' || callback.action === 'menu') {
      await showMainMenu(messageId);
    }
  }

  handleTelegramUpdate.waitForActiveReport = async () => {
    if (reportPromise) {
      await reportPromise;
    }
  };

  return handleTelegramUpdate;
}
