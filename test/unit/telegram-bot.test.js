import assert from 'node:assert/strict';
import test from 'node:test';
import { createTelegramBot } from '../../src/bot/telegram-bot.js';
import { createTelegramUpdateHandler } from '../../src/bot/update-handler.js';

function createLogger() {
  const warnings = [];

  return {
    warnings,
    warn(entry) {
      warnings.push(entry);
    },
  };
}

function createDeferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });

  return { promise, resolve };
}

function waitForAbort(signal) {
  return new Promise((resolve) => {
    signal.addEventListener('abort', () => resolve([]), { once: true });
  });
}

async function withControlledRetryTimers(run) {
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  const timers = [];
  const waitingTests = [];

  globalThis.setTimeout = (callback, delay, ...args) => {
    if (delay !== 1000) {
      return originalSetTimeout(callback, delay, ...args);
    }

    const timer = {
      callback: () => callback(...args),
      cleared: false,
      released: false,
    };
    timers.push(timer);
    waitingTests.shift()?.(timer);
    return timer;
  };

  globalThis.clearTimeout = (timer) => {
    if (timers.includes(timer)) {
      timer.cleared = true;
      return;
    }

    originalClearTimeout(timer);
  };

  const nextRetryTimer = () => {
    const timer = timers.find((candidate) => !candidate.cleared && !candidate.released);

    if (timer) {
      return Promise.resolve(timer);
    }

    return new Promise((resolve) => waitingTests.push(resolve));
  };

  const releaseRetryTimer = (timer) => {
    assert.equal(timer.cleared, false);
    timer.released = true;
    timer.callback();
  };

  try {
    await run({ nextRetryTimer, releaseRetryTimer });
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }
}

test('passes increasing offsets to Long Polling and processes each update once', async () => {
  const requests = [];
  const handledUpdateIds = [];
  let secondRequestStarted;
  const secondRequest = new Promise((resolve) => {
    secondRequestStarted = resolve;
  });
  const telegramClient = {
    async getUpdates(options) {
      requests.push(options);

      if (requests.length === 1) {
        return [{ update_id: 40 }, { update_id: 41 }];
      }

      secondRequestStarted();
      return new Promise((resolve) => {
        options.signal.addEventListener('abort', () => resolve([]), { once: true });
      });
    },
  };
  const logger = createLogger();
  const bot = createTelegramBot({
    telegramClient,
    updateHandler: async (update) => handledUpdateIds.push(update.update_id),
    logger,
  });

  const polling = bot.startPolling();
  await secondRequest;

  assert.deepEqual(
    requests.slice(0, 2).map(({ offset, timeout }) => ({ offset, timeout })),
    [
      { offset: undefined, timeout: 30 },
      { offset: 42, timeout: 30 },
    ],
  );
  assert.deepEqual(handledUpdateIds, [40, 41]);
  assert.equal(bot.startPolling(), polling);

  await bot.stopPolling();
  await polling;
  assert.deepEqual(logger.warnings, []);
});

test('retries polling after transient errors without exposing error details', async () => {
  await withControlledRetryTimers(async ({ nextRetryTimer, releaseRetryTimer }) => {
    const warnings = [];
    let secondRequestStarted;
    const secondRequest = new Promise((resolve) => {
      secondRequestStarted = resolve;
    });
    let requestCount = 0;
    const telegramClient = {
      async getUpdates({ signal }) {
        requestCount += 1;

        if (requestCount === 1) {
          throw new Error('sensitive token and URL');
        }

        secondRequestStarted();
        return new Promise((resolve) => {
          signal.addEventListener('abort', () => resolve([]), { once: true });
        });
      },
    };
    const bot = createTelegramBot({
      telegramClient,
      updateHandler: async () => {},
      logger: {
        warn(entry) {
          warnings.push(entry);
        },
      },
    });

    const polling = bot.startPolling();
    const retryTimer = await nextRetryTimer();

    assert.deepEqual(warnings, [{ event: 'telegram_poll_failed' }]);
    releaseRetryTimer(retryTimer);
    await secondRequest;
    await bot.stopPolling();
    await polling;
  });
});

test('stopPolling aborts the active request and waits for the polling loop', async () => {
  let requestStarted;
  const request = new Promise((resolve) => {
    requestStarted = resolve;
  });
  let requestSignal;
  const telegramClient = {
    getUpdates({ signal }) {
      requestSignal = signal;
      requestStarted();
      return new Promise((resolve, reject) => {
        signal.addEventListener(
          'abort',
          () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          },
          { once: true },
        );
      });
    },
  };
  const bot = createTelegramBot({
    telegramClient,
    updateHandler: async () => {},
    logger: createLogger(),
  });

  const polling = bot.startPolling();
  await request;
  await Promise.all([bot.stopPolling(), bot.stopPolling()]);
  await polling;

  assert.equal(requestSignal.aborted, true);
});

test('keeps the previous offset after the first update fails and advances after retry success', async () => {
  await withControlledRetryTimers(async ({ nextRetryTimer, releaseRetryTimer }) => {
    const requests = [];
    const nextPollStarted = createDeferred();
    const telegramClient = {
      async getUpdates(options) {
        requests.push(options);

        if (requests.length <= 2) {
          return [{ update_id: 40 }];
        }

        nextPollStarted.resolve();
        return waitForAbort(options.signal);
      },
    };
    const handledUpdateIds = [];
    let handlingAttempts = 0;
    const logger = createLogger();
    const bot = createTelegramBot({
      telegramClient,
      updateHandler: async (update) => {
        handlingAttempts += 1;
        handledUpdateIds.push(update.update_id);

        if (handlingAttempts === 1) {
          throw new Error('private update contents');
        }
      },
      logger,
    });

    const polling = bot.startPolling();
    const retryTimer = await nextRetryTimer();

    assert.deepEqual(
      requests.map(({ offset }) => offset),
      [undefined],
    );
    assert.deepEqual(handledUpdateIds, [40]);
    assert.deepEqual(logger.warnings, [{ event: 'telegram_update_handling_failed' }]);
    releaseRetryTimer(retryTimer);
    await nextPollStarted.promise;

    assert.deepEqual(
      requests.map(({ offset }) => offset),
      [undefined, undefined, 41],
    );
    assert.deepEqual(handledUpdateIds, [40, 40]);
    await bot.stopPolling();
    await polling;
  });
});

test('preserves successful offsets when the second update in a batch fails', async () => {
  await withControlledRetryTimers(async ({ nextRetryTimer, releaseRetryTimer }) => {
    const requests = [];
    const nextPollStarted = createDeferred();
    const telegramClient = {
      async getUpdates(options) {
        requests.push(options);

        if (requests.length === 1) {
          return [{ update_id: 40 }, { update_id: 41 }];
        }

        if (requests.length === 2) {
          return [{ update_id: 41 }];
        }

        nextPollStarted.resolve();
        return waitForAbort(options.signal);
      },
    };
    const handledUpdateIds = [];
    let update41Attempts = 0;
    const logger = createLogger();
    const bot = createTelegramBot({
      telegramClient,
      updateHandler: async (update) => {
        handledUpdateIds.push(update.update_id);

        if (update.update_id === 41 && update41Attempts++ === 0) {
          throw new Error('private update contents');
        }
      },
      logger,
    });

    const polling = bot.startPolling();
    const retryTimer = await nextRetryTimer();

    assert.deepEqual(
      requests.map(({ offset }) => offset),
      [undefined],
    );
    assert.deepEqual(handledUpdateIds, [40, 41]);
    releaseRetryTimer(retryTimer);
    await nextPollStarted.promise;

    assert.deepEqual(
      requests.map(({ offset }) => offset),
      [undefined, 41, 42],
    );
    assert.deepEqual(handledUpdateIds, [40, 41, 41]);
    assert.deepEqual(logger.warnings, [{ event: 'telegram_update_handling_failed' }]);
    await bot.stopPolling();
    await polling;
  });
});

test('does not process later batch updates until the failed update succeeds', async () => {
  await withControlledRetryTimers(async ({ nextRetryTimer, releaseRetryTimer }) => {
    const requests = [];
    const nextPollStarted = createDeferred();
    const telegramClient = {
      async getUpdates(options) {
        requests.push(options);

        if (requests.length === 1) {
          return [{ update_id: 40 }, { update_id: 41 }, { update_id: 42 }];
        }

        if (requests.length === 2) {
          return [{ update_id: 41 }, { update_id: 42 }];
        }

        nextPollStarted.resolve();
        return waitForAbort(options.signal);
      },
    };
    const handledUpdateIds = [];
    let update41Attempts = 0;
    const bot = createTelegramBot({
      telegramClient,
      updateHandler: async (update) => {
        handledUpdateIds.push(update.update_id);

        if (update.update_id === 41 && update41Attempts++ === 0) {
          throw new Error('private update contents');
        }
      },
      logger: createLogger(),
    });

    const polling = bot.startPolling();
    const retryTimer = await nextRetryTimer();

    assert.deepEqual(handledUpdateIds, [40, 41]);
    releaseRetryTimer(retryTimer);
    await nextPollStarted.promise;

    assert.deepEqual(handledUpdateIds, [40, 41, 41, 42]);
    assert.deepEqual(
      requests.map(({ offset }) => offset),
      [undefined, 41, 43],
    );
    await bot.stopPolling();
    await polling;
  });
});

test('does not poll again when stopped during the retry delay', async () => {
  await withControlledRetryTimers(async ({ nextRetryTimer }) => {
    const requests = [];
    const telegramClient = {
      async getUpdates(options) {
        requests.push(options);
        return [{ update_id: 40 }];
      },
    };
    const logger = createLogger();
    const bot = createTelegramBot({
      telegramClient,
      updateHandler: async () => {
        throw new Error('private update contents');
      },
      logger,
    });

    const polling = bot.startPolling();
    const retryTimer = await nextRetryTimer();

    await bot.stopPolling();
    await polling;

    assert.equal(retryTimer.cleared, true);
    assert.equal(requests.length, 1);
    assert.deepEqual(logger.warnings, [{ event: 'telegram_update_handling_failed' }]);
  });
});

test('polls and handles other updates while a report is still running', async () => {
  const requests = [];
  const sentMessages = [];
  const reportDates = [];
  const reportStarted = createDeferred();
  const finishReport = createDeferred();
  const reportFinished = createDeferred();
  const nextPollStarted = createDeferred();
  const chatId = '-100123456789';
  const telegramClient = {
    async getUpdates(options) {
      requests.push(options);

      if (requests.length === 1) {
        return [{ update_id: 50, message: { chat: { id: chatId }, text: '/today' } }];
      }

      if (requests.length === 2) {
        return [
          { update_id: 51, message: { chat: { id: chatId }, text: '/yesterday' } },
          { update_id: 52, message: { chat: { id: chatId }, text: '/help' } },
        ];
      }

      nextPollStarted.resolve();
      return new Promise((resolve) => {
        options.signal.addEventListener('abort', () => resolve([]), { once: true });
      });
    },
    async sendMessage(text) {
      sentMessages.push(text);
    },
    async editMessageText() {},
    async answerCallbackQuery() {},
  };
  const reportService = {
    runReport(date) {
      reportDates.push(date);
      reportStarted.resolve();
      return finishReport.promise.then(() => reportFinished.resolve());
    },
  };
  const logger = createLogger();
  const updateHandler = createTelegramUpdateHandler({
    telegramClient,
    reportService,
    logger,
    chatId,
    now: () => new Date('2026-12-13T22:30:00.000Z'),
  });
  const bot = createTelegramBot({ telegramClient, updateHandler, logger });
  const polling = bot.startPolling();

  await reportStarted.promise;
  await nextPollStarted.promise;

  assert.deepEqual(reportDates, ['2026-12-14']);
  assert.deepEqual(
    requests.map(({ offset }) => offset),
    [undefined, 51, 53],
  );
  assert.ok(sentMessages.includes('Отчёт уже формируется. Дождитесь завершения текущего запроса'));
  assert.ok(sentMessages.some((message) => message.startsWith('Доступные команды:')));
  assert.deepEqual(logger.warnings, []);

  finishReport.resolve();
  await reportFinished.promise;
  await bot.stopPolling();
  await polling;
});

test('acknowledges a failed report update when its failure notification also fails', async () => {
  const requests = [];
  const notificationAttempted = createDeferred();
  const nextPollStarted = createDeferred();
  const chatId = '-100123456789';
  let reportRunCount = 0;
  const logger = createLogger();
  const telegramClient = {
    async getUpdates(options) {
      requests.push(options);

      if (requests.length === 1) {
        return [{ update_id: 60, message: { chat: { id: chatId }, text: '/today' } }];
      }

      if (requests.length === 2) {
        return [{ update_id: 60, message: { chat: { id: chatId }, text: '/today' } }];
      }

      nextPollStarted.resolve();
      return new Promise((resolve) => {
        options.signal.addEventListener('abort', () => resolve([]), { once: true });
      });
    },
    async sendMessage(text) {
      assert.equal(text, 'Не удалось сформировать отчёт. Попробуйте запросить его повторно');
      notificationAttempted.resolve();
      throw new Error('private report details and token');
    },
    async editMessageText() {},
    async answerCallbackQuery() {},
  };
  const updateHandler = createTelegramUpdateHandler({
    telegramClient,
    reportService: {
      async runReport() {
        reportRunCount += 1;
        throw new Error('private order number and token');
      },
    },
    logger,
    chatId,
    now: () => new Date('2026-12-14T10:00:00.000Z'),
  });
  const bot = createTelegramBot({ telegramClient, updateHandler, logger });
  const polling = bot.startPolling();

  await notificationAttempted.promise;
  await nextPollStarted.promise;

  assert.equal(reportRunCount, 1);
  assert.deepEqual(
    requests.map(({ offset }) => offset),
    [undefined, 61, 61],
  );
  assert.deepEqual(logger.warnings, [
    { event: 'telegram_report_failed' },
    { event: 'telegram_report_failure_notification_failed' },
  ]);
  assert.doesNotMatch(JSON.stringify(logger.warnings), /private|token|order number/);

  await bot.stopPolling();
  await polling;
});
