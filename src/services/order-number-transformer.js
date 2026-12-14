export function transformOrderNumber(orderNumber, reportPolicy) {
  if (typeof orderNumber !== 'string') {
    throw new TypeError('orderNumber must be a string');
  }

  if (
    reportPolicy === null ||
    typeof reportPolicy !== 'object' ||
    Array.isArray(reportPolicy) ||
    typeof reportPolicy.invertOrderNumbers !== 'boolean'
  ) {
    throw new TypeError('reportPolicy must include a boolean invertOrderNumbers');
  }

  if (!reportPolicy.invertOrderNumbers) {
    return orderNumber;
  }

  const reversedDigits = (orderNumber.match(/\d/g) ?? []).reverse();
  let digitIndex = 0;

  return orderNumber.replace(/\d/g, () => reversedDigits[digitIndex++]);
}
