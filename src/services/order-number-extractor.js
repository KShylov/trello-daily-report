const ORDER_NUMBER_PATTERN =
  /(?<![\p{L}\p{N}_-])(?:НФНФ|ЗП|НФ)[ -]?\d+(?:[ -]*\d+)*(?![\p{N}_-])/giu;

function normalizeOrderNumber(orderNumber) {
  const digits = orderNumber.match(/\d/g).join('');

  return {
    orderNumber: `ЗП-${digits.slice(-4).padStart(4, '0')}`,
    isShort: digits.length < 4,
  };
}

export function extractOrderNumberDetails(text) {
  if (typeof text !== 'string') {
    throw new TypeError('text must be a string');
  }

  const foundOrderNumberDetails = [];
  const normalizedOrderNumbers = new Map();

  for (const match of text.matchAll(ORDER_NUMBER_PATTERN)) {
    const orderNumberDetails = normalizeOrderNumber(match[0]);
    const existingOrderNumberDetails = normalizedOrderNumbers.get(orderNumberDetails.orderNumber);

    if (existingOrderNumberDetails) {
      existingOrderNumberDetails.isShort ||= orderNumberDetails.isShort;
      continue;
    }

    normalizedOrderNumbers.set(orderNumberDetails.orderNumber, orderNumberDetails);
    foundOrderNumberDetails.push(orderNumberDetails);
  }

  return foundOrderNumberDetails;
}

export function extractOrderNumbers(text) {
  return extractOrderNumberDetails(text).map(({ orderNumber }) => orderNumber);
}
