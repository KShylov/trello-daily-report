const POLLING_TIMEOUT_SECONDS = 30;
const RETRY_DELAY_MILLISECONDS = 1000;

function waitBeforeRetry(signal) {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }

    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, RETRY_DELAY_MILLISECONDS);

    signal.addEventListener('abort', finish, { once: true });
  });
}

function isValidUpdateId(updateId) {
  return Number.isSafeInteger(updateId) && updateId >= 0 && updateId < Number.MAX_SAFE_INTEGER;
}

export function createTelegramBot({ telegramClient, updateHandler, logger }) {
  if (!telegramClient || typeof telegramClient.getUpdates !== 'function') {
    throw new TypeError('Telegram bot requires a Telegram client');
  }

  if (typeof updateHandler !== 'function') {
    throw new TypeError('Telegram bot requires an update handler');
  }

  if (!logger || typeof logger.warn !== 'function') {
    throw new TypeError('Telegram bot requires a logger');
  }

  let offset;
  let pollingController;
  let pollingPromise;

  async function poll(signal) {
    while (!signal.aborted) {
      try {
        const updates = await telegramClient.getUpdates({
          offset,
          timeout: POLLING_TIMEOUT_SECONDS,
          signal,
        });

        if (!Array.isArray(updates)) {
          throw new Error('Telegram client returned an invalid updates response');
        }

        let updateHandlingFailed = false;

        for (const update of updates) {
          if (signal.aborted) {
            break;
          }

          if (!update || typeof update !== 'object' || !isValidUpdateId(update.update_id)) {
            logger.warn({ event: 'telegram_update_invalid' });
            continue;
          }

          if (offset !== undefined && update.update_id < offset) {
            continue;
          }

          try {
            await updateHandler(update);
          } catch {
            logger.warn({ event: 'telegram_update_handling_failed' });
            updateHandlingFailed = true;
            break;
          }

          offset = Math.max(offset ?? 0, update.update_id + 1);
        }

        if (updateHandlingFailed) {
          if (signal.aborted) {
            break;
          }

          await waitBeforeRetry(signal);
        }
      } catch {
        if (signal.aborted) {
          break;
        }

        logger.warn({ event: 'telegram_poll_failed' });
        await waitBeforeRetry(signal);
      }
    }
  }

  function startPolling() {
    if (pollingPromise) {
      return pollingPromise;
    }

    const controller = new AbortController();
    pollingController = controller;
    pollingPromise = poll(controller.signal).finally(() => {
      if (pollingController === controller) {
        pollingController = undefined;
        pollingPromise = undefined;
      }
    });

    return pollingPromise;
  }

  async function stopPolling() {
    const currentPolling = pollingPromise;

    if (!currentPolling) {
      return;
    }

    pollingController.abort();
    await currentPolling;
  }

  return { startPolling, stopPolling };
}
