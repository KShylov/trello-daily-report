const ORDER_NUMBER_PATTERN =
  /(?<![\p{L}\p{N}_-])(?:ЗП(?:\d{4}| \d{4}|-\d{4})|НФ(?:\d{4}-\d{4}|\d{8}| \d{8}|\d{4} - \d{4}))(?![\p{L}\p{N}_-])/giu;

function normalizeOrderNumber(orderNumber) {
  return orderNumber.toUpperCase().replace(/[ -]/g, '');
}

export function extractOrderNumbers(text) {
  if (typeof text !== 'string') {
    throw new TypeError('text must be a string');
  }

  const foundOrderNumbers = [];
  const normalizedOrderNumbers = new Set();

  for (const match of text.matchAll(ORDER_NUMBER_PATTERN)) {
    const orderNumber = match[0];
    const normalizedOrderNumber = normalizeOrderNumber(orderNumber);

    if (!normalizedOrderNumbers.has(normalizedOrderNumber)) {
      normalizedOrderNumbers.add(normalizedOrderNumber);
      foundOrderNumbers.push(orderNumber);
    }
  }

  return foundOrderNumbers;
}
