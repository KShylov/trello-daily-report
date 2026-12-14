import { formatTelegramReport } from './telegram-report-formatter.js';

export function createReportService(dependencies) {
  if (dependencies === null || typeof dependencies !== 'object' || Array.isArray(dependencies)) {
    throw new TypeError('dependencies must be an object');
  }

  const { trelloReportService, telegramClient } = dependencies;

  if (typeof trelloReportService?.generateReport !== 'function') {
    throw new TypeError('trelloReportService must provide generateReport');
  }

  if (typeof telegramClient?.sendMessage !== 'function') {
    throw new TypeError('telegramClient must provide sendMessage');
  }

  return {
    async runReport(reportDate) {
      const report = await trelloReportService.generateReport(reportDate);
      const message = formatTelegramReport(report);

      return telegramClient.sendMessage(message);
    },
  };
}
