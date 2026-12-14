import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCalendar,
  getCurrentKyivMonth,
  getTodayInKyiv,
  getYesterdayInKyiv,
  parseCalendarCallbackData,
} from '../../src/bot/calendar.js';

function getWeekRows(calendar) {
  const rows = calendar.replyMarkup.inline_keyboard;
  const navigationIndex = rows.findIndex((row) =>
    row.some((button) => button.callback_data.startsWith('calendar:month:')),
  );

  return rows.slice(0, navigationIndex);
}

function getDayButtons(calendar) {
  return getWeekRows(calendar)
    .flat()
    .filter((button) => button.callback_data.startsWith('calendar:day:'));
}

test('builds a Monday-first calendar for a month that starts on Monday', () => {
  const calendar = createCalendar('2026-06');
  const weekRows = getWeekRows(calendar);

  assert.match(calendar.text, /^Июнь 2026\nПн\s+Вт\s+Ср\s+Чт\s+Пт\s+Сб\s+Вс$/);
  assert.equal(weekRows[0][0].callback_data, 'calendar:day:2026-06-01');
  assert.deepEqual(
    weekRows[0].map((button) => button.text),
    ['1', '2', '3', '4', '5', '6', '7'],
  );
});

test('keeps Sunday-starting months aligned with empty cells before day one', () => {
  const calendar = createCalendar('2026-11');
  const firstWeek = getWeekRows(calendar)[0];

  assert.equal(firstWeek.length, 7);
  assert.deepEqual(
    firstWeek.slice(0, 6).map((button) => button.callback_data),
    Array(6).fill('calendar:blank'),
  );
  assert.equal(firstWeek[6].callback_data, 'calendar:day:2026-11-01');
});

test('uses the correct number of days for regular and leap-year months', () => {
  assert.equal(getDayButtons(createCalendar('2026-06')).length, 30);
  assert.equal(getDayButtons(createCalendar('2024-02')).length, 29);
  assert.equal(getDayButtons(createCalendar('2025-02')).length, 28);
});

test('generates navigation callbacks across December and January year boundaries', () => {
  const december = createCalendar('2026-12');
  const january = createCalendar('2027-01');
  const decemberNavigation = december.replyMarkup.inline_keyboard.find((row) =>
    row.some((button) => button.callback_data.startsWith('calendar:month:')),
  );
  const januaryNavigation = january.replyMarkup.inline_keyboard.find((row) =>
    row.some((button) => button.callback_data.startsWith('calendar:month:')),
  );

  assert.deepEqual(
    decemberNavigation.map((button) => button.callback_data),
    ['calendar:month:2026-11', 'calendar:month:2027-01'],
  );
  assert.deepEqual(
    januaryNavigation.map((button) => button.callback_data),
    ['calendar:month:2026-12', 'calendar:month:2027-02'],
  );
});

test('parses valid selected days and rejects invalid dates or callback commands', () => {
  assert.deepEqual(parseCalendarCallbackData('calendar:day:2026-12-14'), {
    action: 'date',
    date: '2026-12-14',
  });
  assert.equal(parseCalendarCallbackData('calendar:day:2026-02-30'), undefined);
  assert.equal(parseCalendarCallbackData('calendar:month:2026-13'), undefined);
  assert.equal(parseCalendarCallbackData('calendar:run-report'), undefined);
  assert.equal(parseCalendarCallbackData('x'.repeat(65)), undefined);
});

test('resolves current and previous dates in Europe/Kyiv using supplied time', () => {
  const now = new Date('2026-12-13T22:30:00.000Z');

  assert.equal(getCurrentKyivMonth(now), '2026-12');
  assert.equal(getTodayInKyiv(now), '2026-12-14');
  assert.equal(getYesterdayInKyiv(now), '2026-12-13');
});

test('rejects invalid calendar months', () => {
  assert.throws(() => createCalendar('2026-13'), /valid in YYYY-MM format/);
  assert.throws(() => createCalendar('0000-01'), /valid in YYYY-MM format/);
});
