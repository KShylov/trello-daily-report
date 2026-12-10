import { TelegramClient } from '../src/clients/telegram-client.js';
import { formatTelegramReport } from '../src/services/telegram-report-formatter.js';

async function main() {
  try {
    const { config } = await import('../src/config/index.js');
    const report = {
      reportDate: '2026-12-10',
      cardsWithOrders: [
        {
          orderNumbers: ['12345', '12346'],
          taskDescription: 'Проверка установки оборудования',
          cardUrl: 'https://trello.com/c/example123',
        },
        {
          orderNumbers: ['98765'],
          taskDescription: 'Плановое техническое обслуживание',
          cardUrl: 'https://trello.com/c/example456',
        },
      ],
      cardsWithoutOrders: [
        {
          taskDescription: 'Проверка оборудования на объекте',
          cardUrl: 'https://trello.com/c/example789',
        },
      ],
    };
    const message = formatTelegramReport(report);
    const telegramClient = new TelegramClient(config);

    await telegramClient.sendMessage(message);
    process.stdout.write('Telegram test report sent successfully.\n');
  } catch (error) {
    if (error instanceof Error) {
      process.stderr.write(`Telegram test report failed: ${error.message}\n`);
    } else {
      process.stderr.write('Telegram test report failed with a non-Error rejection.\n');
    }

    process.exitCode = 1;
  }
}

await main();
