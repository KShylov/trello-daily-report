import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { runTelegramBot } from '../../src/index.js';

function createLogger() {
  const entries = [];

  return {
    entries,
    info(entry) {
      entries.push(entry);
    },
    error(entry) {
      entries.push(entry);
    },
  };
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  test(`${signal} gracefully stops the bot once and removes signal listeners`, async () => {
    const processObject = new EventEmitter();
    const logger = createLogger();
    let resolveStart;
    let stopCount = 0;
    let startStarted;
    const startStartedPromise = new Promise((resolve) => {
      startStarted = resolve;
    });

    const running = runTelegramBot({
      loadConfig: async () => ({ config: { telegram: { chatId: 'test-chat' } } }),
      createApplication: () => ({
        start() {
          startStarted();
          return new Promise((resolve) => {
            resolveStart = resolve;
          });
        },
        async stop() {
          stopCount += 1;
          resolveStart();
        },
      }),
      processObject,
      logger,
    });

    await startStartedPromise;
    processObject.emit(signal);
    processObject.emit(signal);
    await running;

    assert.equal(stopCount, 1);
    assert.equal(processObject.listenerCount('SIGINT'), 0);
    assert.equal(processObject.listenerCount('SIGTERM'), 0);
    assert.deepEqual(logger.entries, [
      { event: 'telegram_bot_started' },
      { event: 'telegram_bot_shutdown_requested', signal },
    ]);
  });
}

test('startup errors set a nonzero exit code without logging error contents', async () => {
  const processObject = new EventEmitter();
  const logger = createLogger();
  processObject.exitCode = 0;

  await runTelegramBot({
    loadConfig: async () => {
      throw new Error('secret token and private configuration');
    },
    processObject,
    logger,
  });

  assert.equal(processObject.exitCode, 1);
  assert.deepEqual(logger.entries, [{ event: 'telegram_bot_start_failed' }]);
});
