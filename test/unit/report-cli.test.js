import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { parseReportArguments, resolveReportDate, runReportCli } from '../../src/cli/report.js';

const reportDate = '2026-12-10';
const cliPath = fileURLToPath(new URL('../../src/cli/report.js', import.meta.url));

test('parses a supplied date argument', () => {
  assert.deepEqual(parseReportArguments([`--date=${reportDate}`]), { date: reportDate });
});

test('accepts omitted date and resolves today in Europe/Kyiv', () => {
  assert.deepEqual(parseReportArguments([]), {});
  assert.equal(resolveReportDate(undefined, new Date('2026-12-10T23:30:00.000Z')), '2026-12-11');
});

test('resolves report date from the supplied date without changing it', () => {
  assert.equal(resolveReportDate(reportDate), reportDate);
});

test('rejects malformed and impossible calendar dates', () => {
  for (const date of ['2026-2-10', '2026-02-30', 'not-a-date', '']) {
    assert.throws(() => resolveReportDate(date), /date must be a valid date in YYYY-MM-DD format/);
  }
});

test('rejects unknown options and extra positional arguments', () => {
  assert.throws(
    () => parseReportArguments(['--unknown']),
    (error) => error.code === 'commander.unknownOption',
  );
  assert.throws(
    () => parseReportArguments(['unexpected']),
    (error) => error.code === 'commander.excessArguments',
  );
});

test('passes the resolved date to ReportService and prints a safe success message', async () => {
  const calls = [];
  const stdout = [];
  const stderr = [];

  const exitCode = await runReportCli({
    args: [`--date=${reportDate}`],
    createService: async () => ({
      async runReport(date) {
        calls.push(date);
        return { message_id: 1 };
      },
    }),
    stdout: (message) => stdout.push(message),
    stderr: (message) => stderr.push(message),
  });

  assert.equal(exitCode, 0);
  assert.deepEqual(calls, [reportDate]);
  assert.deepEqual(stdout, [`Report for ${reportDate} sent successfully.`]);
  assert.deepEqual(stderr, []);
});

test('uses the current Kyiv date when no date is provided', async () => {
  let receivedDate;
  const exitCode = await runReportCli({
    args: [],
    now: new Date('2026-12-10T23:30:00.000Z'),
    createService: async () => ({
      async runReport(date) {
        receivedDate = date;
      },
    }),
    stdout() {},
    stderr() {},
  });

  assert.equal(exitCode, 0);
  assert.equal(receivedDate, '2026-12-11');
});

test('does not create the report service for invalid dates or unknown arguments', async () => {
  let createServiceCalled = false;
  const createService = async () => {
    createServiceCalled = true;
    return { async runReport() {} };
  };
  const stderr = [];

  for (const args of [['--date=2026-02-30'], ['--unknown']]) {
    const exitCode = await runReportCli({
      args,
      createService,
      stdout() {},
      stderr: (message) => stderr.push(message),
    });

    assert.equal(exitCode, 2);
  }

  assert.equal(createServiceCalled, false);
  assert.equal(stderr.length, 2);
});

test('returns a nonzero process exit code for an invalid date', () => {
  const result = spawnSync(process.execPath, [cliPath, '--date=2026-02-30'], {
    encoding: 'utf8',
  });

  assert.equal(result.error, undefined);
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Invalid arguments or report date/);
});

test('runs only ReportService and does not start Scheduler or Long Polling', async () => {
  let schedulerStarted = false;
  let longPollingStarted = false;
  let reportRunCount = 0;

  const exitCode = await runReportCli({
    args: [`--date=${reportDate}`],
    createService: async () => ({
      async runReport() {
        reportRunCount += 1;
      },
      startScheduler() {
        schedulerStarted = true;
      },
      startLongPolling() {
        longPollingStarted = true;
      },
    }),
    stdout() {},
    stderr() {},
  });

  assert.equal(exitCode, 0);
  assert.equal(reportRunCount, 1);
  assert.equal(schedulerStarted, false);
  assert.equal(longPollingStarted, false);
});

test('does not expose service errors in CLI output and returns a nonzero code', async () => {
  const stdout = [];
  const stderr = [];
  const exitCode = await runReportCli({
    args: [`--date=${reportDate}`],
    createService: async () => ({
      async runReport() {
        throw new Error('Sensitive order number and token');
      },
    }),
    stdout: (message) => stdout.push(message),
    stderr: (message) => stderr.push(message),
  });

  assert.equal(exitCode, 1);
  assert.deepEqual(stdout, []);
  assert.deepEqual(stderr, ['Report failed. Check configuration and service availability.']);
  assert.doesNotMatch(stderr.join('\n'), /Sensitive order number|token/);
});
