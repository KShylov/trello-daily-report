import { Command } from 'commander';
import moment from 'moment-timezone';
import { pathToFileURL } from 'node:url';
import { TelegramClient } from '../clients/telegram-client.js';
import { TrelloClient } from '../clients/trello-client.js';
import { createReportService } from '../services/report-service.js';
import { createTrelloReportService } from '../services/trello-report-service.js';

const REPORT_TIMEZONE = 'Europe/Kyiv';
const USAGE = 'Usage: npm run report -- [--date=YYYY-MM-DD]';

export function parseReportArguments(args) {
  if (!Array.isArray(args) || args.some((argument) => typeof argument !== 'string')) {
    throw new TypeError('arguments must be an array of strings');
  }

  const command = new Command();
  command
    .name('report')
    .allowExcessArguments(false)
    .exitOverride()
    .option('--date <date>', 'Report date in YYYY-MM-DD format');
  command.configureOutput({ writeOut() {}, writeErr() {} });
  command.parse(args, { from: 'user' });

  return command.opts();
}

export function resolveReportDate(date, now = new Date()) {
  if (date === undefined) {
    return moment(now).tz(REPORT_TIMEZONE).format('YYYY-MM-DD');
  }

  if (typeof date !== 'string') {
    throw new TypeError('date must be a valid date in YYYY-MM-DD format');
  }

  const parsedDate = moment(date, 'YYYY-MM-DD', true);

  if (!parsedDate.isValid() || parsedDate.format('YYYY-MM-DD') !== date) {
    throw new TypeError('date must be a valid date in YYYY-MM-DD format');
  }

  return date;
}

async function createConfiguredReportService() {
  const { config } = await import('../config/index.js');
  const trelloClient = new TrelloClient(config);
  const telegramClient = new TelegramClient(config);
  const trelloReportService = createTrelloReportService({
    trelloClient,
    listId: config.trello.listId,
    reportPolicy: config.report,
  });

  return createReportService({ trelloReportService, telegramClient });
}

export async function runReportCli({
  args = process.argv.slice(2),
  now = new Date(),
  createService = createConfiguredReportService,
  stdout = (message) => process.stdout.write(`${message}\n`),
  stderr = (message) => process.stderr.write(`${message}\n`),
} = {}) {
  let reportDate;

  try {
    const options = parseReportArguments(args);
    reportDate = resolveReportDate(options.date, now);
  } catch {
    stderr(`Invalid arguments or report date. ${USAGE}`);
    return 2;
  }

  try {
    const reportService = await createService();
    await reportService.runReport(reportDate);
    stdout(`Report for ${reportDate} sent successfully.`);
    return 0;
  } catch {
    stderr('Report failed. Check configuration and service availability.');
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runReportCli();
}
