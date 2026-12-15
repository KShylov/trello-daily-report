const HTML_ESCAPE_CHARACTERS = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPE_CHARACTERS[character]);
}

function isValidReportDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsedDate = new Date(`${value}T00:00:00.000Z`);

  return !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value;
}

function validateReport(report) {
  if (report === null || typeof report !== 'object' || Array.isArray(report)) {
    throw new TypeError('Report must be an object');
  }

  const allowedFields = new Set([
    'reportDate',
    'orderNumbers',
    'shortOrderNumberIndexes',
    'hasCardsWithoutOrderNumbers',
  ]);
  const fields = Object.keys(report);

  if (fields.some((field) => !allowedFields.has(field)) || fields.length !== allowedFields.size) {
    throw new TypeError('Report contains unsupported or missing fields');
  }

  if (!isValidReportDate(report.reportDate)) {
    throw new TypeError('reportDate must be a valid date in YYYY-MM-DD format');
  }

  if (!Array.isArray(report.orderNumbers)) {
    throw new TypeError('orderNumbers must be an array');
  }

  for (const [index, orderNumber] of report.orderNumbers.entries()) {
    if (typeof orderNumber !== 'string' || orderNumber.trim() === '') {
      throw new TypeError(`orderNumbers[${index}] must be a non-empty string`);
    }
  }

  if (!Array.isArray(report.shortOrderNumberIndexes)) {
    throw new TypeError('shortOrderNumberIndexes must be an array');
  }

  const shortOrderNumberIndexes = new Set();

  for (const index of report.shortOrderNumberIndexes) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= report.orderNumbers.length ||
      shortOrderNumberIndexes.has(index)
    ) {
      throw new TypeError('shortOrderNumberIndexes must contain unique valid order number indexes');
    }

    shortOrderNumberIndexes.add(index);
  }

  if (typeof report.hasCardsWithoutOrderNumbers !== 'boolean') {
    throw new TypeError('hasCardsWithoutOrderNumbers must be a boolean');
  }

  return shortOrderNumberIndexes;
}

export function formatTelegramReport(report) {
  const shortOrderNumberIndexes = validateReport(report);

  const orders =
    report.orderNumbers.length > 0
      ? report.orderNumbers
          .map((orderNumber, index) =>
            shortOrderNumberIndexes.has(index)
              ? `⚠️ <b>${escapeHtml(orderNumber)}</b>`
              : `• Заказ № ${escapeHtml(orderNumber)}`,
          )
          .join('\n')
      : 'Нет номеров заказов.';
  const warnings = report.hasCardsWithoutOrderNumbers
    ? 'Есть карточки без найденных номеров заказов.'
    : 'Нет предупреждений.';

  return [
    `<b>Ежедневный отчёт за ${escapeHtml(report.reportDate)}</b>`,
    `<b>Номера заказов</b>\n${orders}`,
    `<b>Предупреждения</b>\n${warnings}`,
  ].join('\n\n');
}
