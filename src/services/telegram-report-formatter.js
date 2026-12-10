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

function validateTaskDescription(value, path) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(`${path} must be a non-empty string`);
  }
}

function validateCardUrl(value, path) {
  if (typeof value !== 'string' || value.trim() === '' || value !== value.trim()) {
    throw new TypeError(`${path} must be an absolute HTTPS URL without username or password`);
  }

  let parsedUrl;

  try {
    parsedUrl = new URL(value);
  } catch {
    throw new TypeError(`${path} must be an absolute HTTPS URL without username or password`);
  }

  if (
    parsedUrl.protocol !== 'https:' ||
    parsedUrl.hostname === '' ||
    parsedUrl.username !== '' ||
    parsedUrl.password !== ''
  ) {
    throw new TypeError(`${path} must be an absolute HTTPS URL without username or password`);
  }
}

function validateCard(card, path, requiresOrders) {
  if (card === null || typeof card !== 'object' || Array.isArray(card)) {
    throw new TypeError(`${path} must be an object`);
  }

  validateTaskDescription(card.taskDescription, `${path}.taskDescription`);
  validateCardUrl(card.cardUrl, `${path}.cardUrl`);

  if (requiresOrders) {
    if (!Array.isArray(card.orderNumbers) || card.orderNumbers.length === 0) {
      throw new TypeError(`${path}.orderNumbers must be a non-empty array of strings`);
    }

    for (const [index, orderNumber] of card.orderNumbers.entries()) {
      if (typeof orderNumber !== 'string' || orderNumber.trim() === '') {
        throw new TypeError(`${path}.orderNumbers[${index}] must be a non-empty string`);
      }
    }
  }
}

function validateReport(report) {
  if (report === null || typeof report !== 'object' || Array.isArray(report)) {
    throw new TypeError('Report must be an object');
  }

  if (!isValidReportDate(report.reportDate)) {
    throw new TypeError('reportDate must be a valid date in YYYY-MM-DD format');
  }

  if (!Array.isArray(report.cardsWithOrders)) {
    throw new TypeError('cardsWithOrders must be an array');
  }

  if (!Array.isArray(report.cardsWithoutOrders)) {
    throw new TypeError('cardsWithoutOrders must be an array');
  }

  report.cardsWithOrders.forEach((card, index) =>
    validateCard(card, `cardsWithOrders[${index}]`, true),
  );
  report.cardsWithoutOrders.forEach((card, index) =>
    validateCard(card, `cardsWithoutOrders[${index}]`, false),
  );
}

function formatCardWithOrders(card) {
  const orderNumbers = card.orderNumbers.map(escapeHtml).join(', ');

  return `• Заказ № ${orderNumbers} — ${escapeHtml(card.taskDescription)} (<a href="${escapeHtml(card.cardUrl)}">Trello</a>)`;
}

function formatCardWithoutOrder(card) {
  return `• ${escapeHtml(card.taskDescription)} (<a href="${escapeHtml(card.cardUrl)}">Trello</a>)`;
}

function formatSection(title, cards, formatCard) {
  const entries = cards.length > 0 ? cards.map(formatCard).join('\n') : 'Нет карточек.';

  return `<b>${title}</b>\n${entries}`;
}

export function formatTelegramReport(report) {
  validateReport(report);

  const ordersSection = formatSection(
    'С номерами заказов',
    report.cardsWithOrders,
    formatCardWithOrders,
  );
  const noOrdersSection = formatSection(
    'Без номера заказа',
    report.cardsWithoutOrders,
    formatCardWithoutOrder,
  );

  return [
    `<b>Ежедневный отчёт за ${escapeHtml(report.reportDate)}</b>`,
    ordersSection,
    noOrdersSection,
  ].join('\n\n');
}
