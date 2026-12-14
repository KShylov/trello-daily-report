import { pathToFileURL } from 'node:url';
import pino from 'pino';
import { createTelegramApplication } from './app.js';

async function loadConfiguration() {
  return import('./config/index.js');
}

export async function runTelegramBot({
  loadConfig = loadConfiguration,
  createApplication = createTelegramApplication,
  processObject = process,
  logger = pino(),
} = {}) {
  let application;
  let shutdownRequested = false;
  let shutdownPromise;

  const requestShutdown = (signal) => {
    if (shutdownPromise) {
      return shutdownPromise;
    }

    shutdownRequested = true;
    shutdownPromise = (async () => {
      logger.info({ event: 'telegram_bot_shutdown_requested', signal });

      if (application) {
        try {
          await application.stop();
        } catch {
          logger.error({ event: 'telegram_bot_shutdown_failed' });
          processObject.exitCode = 1;
        }
      }
    })();

    return shutdownPromise;
  };

  const handleSigint = () => {
    void requestShutdown('SIGINT');
  };
  const handleSigterm = () => {
    void requestShutdown('SIGTERM');
  };

  processObject.once('SIGINT', handleSigint);
  processObject.once('SIGTERM', handleSigterm);

  try {
    const { config } = await loadConfig();
    application = createApplication({ config, logger });

    if (shutdownRequested) {
      await application.stop();
    } else {
      logger.info({ event: 'telegram_bot_started' });
      await application.start();

      if (!shutdownRequested) {
        logger.error({ event: 'telegram_polling_stopped_unexpectedly' });
        processObject.exitCode = 1;
      }
    }
  } catch {
    logger.error({ event: 'telegram_bot_start_failed' });
    processObject.exitCode = 1;

    if (application && !shutdownPromise) {
      await requestShutdown('STARTUP_FAILURE');
    }
  } finally {
    processObject.removeListener('SIGINT', handleSigint);
    processObject.removeListener('SIGTERM', handleSigterm);

    if (shutdownPromise) {
      await shutdownPromise;
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runTelegramBot();
}
