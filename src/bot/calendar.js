import moment from 'moment-timezone';

const TIMEZONE = 'Europe/Kyiv';
const MONTH_NAMES = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];
const WEEKDAY_HEADER = 'Пн   Вт   Ср   Чт   Пт   Сб   Вс';
const MIN_SUPPORTED_YEAR = 1;
const MAX_SUPPORTED_YEAR = 9999;

function parseMonth(monthId) {
  if (typeof monthId !== 'string' || !/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(monthId)) {
    return undefined;
  }

  const year = Number(monthId.slice(0, 4));

  if (year < MIN_SUPPORTED_YEAR || year > MAX_SUPPORTED_YEAR) {
    return undefined;
  }

  const month = moment.tz(monthId, 'YYYY-MM', true, TIMEZONE);

  if (!month.isValid() || month.format('YYYY-MM') !== monthId) {
    return undefined;
  }

  return month.startOf('month');
}

function parseDate(date) {
  if (
    typeof date !== 'string' ||
    !/^(?!0000)\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date)
  ) {
    return undefined;
  }

  const parsedDate = moment.tz(date, 'YYYY-MM-DD', true, TIMEZONE);

  if (!parsedDate.isValid() || parsedDate.format('YYYY-MM-DD') !== date) {
    return undefined;
  }

  return parsedDate;
}

function makeMonthCallback(month) {
  if (month.year() < MIN_SUPPORTED_YEAR || month.year() > MAX_SUPPORTED_YEAR) {
    return 'calendar:blank';
  }

  return `calendar:month:${month.format('YYYY-MM')}`;
}

export function getCurrentKyivMonth(now = new Date()) {
  const currentDate = moment.tz(now, TIMEZONE);

  if (!currentDate.isValid()) {
    throw new TypeError('Current date must be valid');
  }

  return currentDate.format('YYYY-MM');
}

export function getTodayInKyiv(now = new Date()) {
  const currentDate = moment.tz(now, TIMEZONE);

  if (!currentDate.isValid()) {
    throw new TypeError('Current date must be valid');
  }

  return currentDate.format('YYYY-MM-DD');
}

export function getYesterdayInKyiv(now = new Date()) {
  const currentDate = moment.tz(now, TIMEZONE);

  if (!currentDate.isValid()) {
    throw new TypeError('Current date must be valid');
  }

  return currentDate.subtract(1, 'day').format('YYYY-MM-DD');
}

export function createCalendar(monthId) {
  const month = parseMonth(monthId);

  if (!month) {
    throw new TypeError('Calendar month must be valid in YYYY-MM format');
  }

  const cells = Array.from({ length: month.isoWeekday() - 1 }, () => null);

  for (let day = 1; day <= month.daysInMonth(); day += 1) {
    cells.push(day);
  }

  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  const weekRows = [];

  for (let index = 0; index < cells.length; index += 7) {
    weekRows.push(
      cells.slice(index, index + 7).map((day) => ({
        text: day === null ? '·' : String(day),
        callback_data:
          day === null
            ? 'calendar:blank'
            : `calendar:day:${month.clone().date(day).format('YYYY-MM-DD')}`,
      })),
    );
  }

  const previousMonth = month.clone().subtract(1, 'month');
  const nextMonth = month.clone().add(1, 'month');

  return {
    text: `${MONTH_NAMES[month.month()]} ${month.format('YYYY')}\n${WEEKDAY_HEADER}`,
    replyMarkup: {
      inline_keyboard: [
        ...weekRows,
        [
          { text: '‹ Предыдущий', callback_data: makeMonthCallback(previousMonth) },
          { text: 'Следующий ›', callback_data: makeMonthCallback(nextMonth) },
        ],
        [
          { text: 'Сегодня', callback_data: 'calendar:today' },
          { text: 'Вчера', callback_data: 'calendar:yesterday' },
        ],
        [
          { text: 'Отмена', callback_data: 'calendar:cancel' },
          { text: 'В меню', callback_data: 'calendar:menu' },
        ],
      ],
    },
  };
}

export function parseCalendarCallbackData(data) {
  if (typeof data !== 'string' || Buffer.byteLength(data, 'utf8') > 64) {
    return undefined;
  }

  if (data === 'report:start') {
    return { action: 'open' };
  }

  if (data === 'calendar:today') {
    return { action: 'today' };
  }

  if (data === 'calendar:yesterday') {
    return { action: 'yesterday' };
  }

  if (data === 'calendar:cancel') {
    return { action: 'cancel' };
  }

  if (data === 'calendar:menu') {
    return { action: 'menu' };
  }

  if (data === 'calendar:choose') {
    return { action: 'choose' };
  }

  if (data === 'calendar:blank') {
    return { action: 'blank' };
  }

  const monthMatch = /^calendar:month:(\d{4}-\d{2})$/.exec(data);

  if (monthMatch && parseMonth(monthMatch[1])) {
    return { action: 'month', month: monthMatch[1] };
  }

  const dateMatch = /^calendar:day:(\d{4}-\d{2}-\d{2})$/.exec(data);

  if (dateMatch && parseDate(dateMatch[1])) {
    return { action: 'date', date: dateMatch[1] };
  }

  return undefined;
}
