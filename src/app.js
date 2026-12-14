import { TelegramClient } from './clients/telegram-client.js';
import { TrelloClient } from './clients/trello-client.js';
import { createTelegramBot } from './bot/telegram-bot.js';
import { createTelegramUpdateHandler } from './bot/update-handler.js';
import { createReportService } from './services/report-service.js';
import { createTrelloReportService } from './services/trello-report-service.js';

export function createTelegramApplication({ config, logger, fetchImplementation }) {
  const telegramClient = new TelegramClient(config, fetchImplementation);
  const trelloClient = new TrelloClient(config, fetchImplementation);
  const trelloReportService = createTrelloReportService({
    trelloClient,
    listId: config.trello.listId,
    reportPolicy: config.report,
  });
  const reportService = createReportService({ trelloReportService, telegramClient });
  const updateHandler = createTelegramUpdateHandler({
    telegramClient,
    reportService,
    logger,
    chatId: config.telegram.chatId,
  });
  const telegramBot = createTelegramBot({ telegramClient, updateHandler, logger });

  return {
    start: () => telegramBot.startPolling(),
    stop: async () => {
      await telegramBot.stopPolling();
      await updateHandler.waitForActiveReport();
    },
  };
}
