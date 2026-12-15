import { extractOrderNumberDetails } from './order-number-extractor.js';
import { transformOrderNumber } from './order-number-transformer.js';

function isValidReportDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsedDate = new Date(`${value}T00:00:00.000Z`);

  return !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value;
}

export function createTrelloReportService(dependencies) {
  if (dependencies === null || typeof dependencies !== 'object' || Array.isArray(dependencies)) {
    throw new TypeError('dependencies must be an object');
  }

  const { trelloClient, listId, reportPolicy } = dependencies;

  if (trelloClient === null || typeof trelloClient?.getListCards !== 'function') {
    throw new TypeError('trelloClient must provide getListCards');
  }

  if (typeof listId !== 'string' || listId.trim() === '') {
    throw new TypeError('listId must be a non-empty string');
  }

  if (
    reportPolicy === null ||
    typeof reportPolicy !== 'object' ||
    Array.isArray(reportPolicy) ||
    typeof reportPolicy.invertOrderNumbers !== 'boolean'
  ) {
    throw new TypeError('reportPolicy must include a boolean invertOrderNumbers');
  }

  const expectedInversion = {
    development: true,
    testing: true,
    production: false,
  }[reportPolicy.appEnv];

  if (expectedInversion === undefined || reportPolicy.invertOrderNumbers !== expectedInversion) {
    throw new TypeError('reportPolicy must use a supported APP_ENV and matching inversion setting');
  }

  return {
    async generateReport(reportDate) {
      if (!isValidReportDate(reportDate)) {
        throw new TypeError('reportDate must be a valid date in YYYY-MM-DD format');
      }

      const cards = await trelloClient.getListCards(listId, {
        filter: 'open',
        completion: 'incomplete',
        dateRange: {
          from: reportDate,
          to: reportDate,
          field: 'effective',
        },
      });

      const extractedOrderNumberDetails = [];
      let hasCardsWithoutOrderNumbers = false;

      for (const card of cards) {
        const cardOrderNumbers = [
          ...extractOrderNumberDetails(card.name),
          ...extractOrderNumberDetails(card.desc),
        ];

        if (cardOrderNumbers.length === 0) {
          hasCardsWithoutOrderNumbers = true;
        }

        extractedOrderNumberDetails.push(...cardOrderNumbers);
      }

      const uniqueOrderNumbers = [];
      const normalizedOrderNumbers = new Map();

      for (const orderNumberDetails of extractedOrderNumberDetails) {
        const existingOrderNumberDetails = normalizedOrderNumbers.get(
          orderNumberDetails.orderNumber,
        );

        if (existingOrderNumberDetails) {
          existingOrderNumberDetails.isShort ||= orderNumberDetails.isShort;
          continue;
        }

        normalizedOrderNumbers.set(orderNumberDetails.orderNumber, orderNumberDetails);
        uniqueOrderNumbers.push(orderNumberDetails);
      }

      const orderNumbers = [];
      const shortOrderNumberIndexes = [];

      for (const orderNumberDetails of uniqueOrderNumbers) {
        if (orderNumberDetails.isShort) {
          shortOrderNumberIndexes.push(orderNumbers.length);
        }

        orderNumbers.push(transformOrderNumber(orderNumberDetails.orderNumber, reportPolicy));
      }

      return {
        reportDate,
        orderNumbers,
        shortOrderNumberIndexes,
        hasCardsWithoutOrderNumbers,
      };
    },
  };
}
