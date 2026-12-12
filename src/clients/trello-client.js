import moment from 'moment-timezone';

const TRELLO_API_BASE_URL = 'https://api.trello.com/1';
const CARD_FIELDS = 'id,closed,name,desc,due,start,dueComplete,dateCompleted,idList';
const LIST_FIELDS = 'id,name,closed';
const KYIV_TIMEZONE = 'Europe/Kyiv';
const CARD_FILTERS = new Set(['all', 'open', 'closed']);
const COMPLETION_FILTERS = new Set(['all', 'completed', 'incomplete']);
const DATE_RANGE_FIELDS = new Set(['due', 'start', 'effective']);

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function isValidTrelloDate(value) {
  return typeof value === 'string' && moment.parseZone(value, moment.ISO_8601, true).isValid();
}

function isOptionalTrelloDate(value) {
  return value === undefined || value === null || isValidTrelloDate(value);
}

function createTrelloClientError(code, message, metadata = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, metadata);
  return error;
}

function invalidCardError(index, field) {
  return createTrelloClientError(
    'TRELLO_INVALID_CARD',
    `Trello returned an invalid card at index ${index}`,
    { cardIndex: index, field },
  );
}

function validateCard(card, index) {
  if (card === null || typeof card !== 'object' || Array.isArray(card)) {
    throw invalidCardError(index, 'card');
  }

  const validations = [
    ['id', isNonEmptyString(card.id)],
    ['closed', typeof card.closed === 'boolean'],
    ['name', typeof card.name === 'string'],
    ['desc', typeof card.desc === 'string'],
    ['due', isOptionalTrelloDate(card.due)],
    ['start', isOptionalTrelloDate(card.start)],
    ['dueComplete', typeof card.dueComplete === 'boolean'],
    ['dateCompleted', isOptionalTrelloDate(card.dateCompleted)],
    ['idList', isNonEmptyString(card.idList)],
  ];
  const invalidField = validations.find(([, isValid]) => !isValid)?.[0];

  if (invalidField !== undefined) {
    throw invalidCardError(index, invalidField);
  }

  return {
    id: card.id,
    closed: card.closed,
    name: card.name,
    desc: card.desc,
    due: card.due ?? null,
    start: card.start ?? null,
    dueComplete: card.dueComplete,
    dateCompleted: card.dateCompleted ?? null,
    idList: card.idList,
  };
}

function validateList(list, index) {
  if (
    list === null ||
    typeof list !== 'object' ||
    Array.isArray(list) ||
    !isNonEmptyString(list.id) ||
    typeof list.name !== 'string' ||
    typeof list.closed !== 'boolean'
  ) {
    throw new Error(`Trello returned an invalid list at index ${index}`);
  }

  return {
    id: list.id,
    name: list.name,
    closed: list.closed,
  };
}

function validateDate(value, name) {
  if (
    typeof value !== 'string' ||
    !moment(value, 'YYYY-MM-DD', true).isValid() ||
    moment(value, 'YYYY-MM-DD', true).format('YYYY-MM-DD') !== value
  ) {
    throw new TypeError(`${name} must be a valid date in YYYY-MM-DD format`);
  }
}

function validateDateRange(dateRange) {
  if (dateRange === undefined) {
    return null;
  }

  if (dateRange === null || typeof dateRange !== 'object' || Array.isArray(dateRange)) {
    throw new TypeError('dateRange must be an object');
  }

  if (!DATE_RANGE_FIELDS.has(dateRange.field)) {
    throw new TypeError('dateRange.field must be due, start, or effective');
  }

  const { from, to } = dateRange;
  const hasFrom = from !== undefined;
  const hasTo = to !== undefined;

  if (hasFrom) {
    validateDate(from, 'dateRange.from');
  }

  if (hasTo) {
    validateDate(to, 'dateRange.to');
  }

  if (hasFrom && hasTo && from > to) {
    throw new RangeError('dateRange.from must not be later than dateRange.to');
  }

  if (!hasFrom && !hasTo) {
    return null;
  }

  return { from, to, field: dateRange.field };
}

function validateOptions(options) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('options must be an object');
  }

  const filter = options.filter === undefined ? 'all' : options.filter;
  const completion = options.completion === undefined ? 'all' : options.completion;

  if (!CARD_FILTERS.has(filter)) {
    throw new TypeError('filter must be all, open, or closed');
  }

  if (!COMPLETION_FILTERS.has(completion)) {
    throw new TypeError('completion must be all, completed, or incomplete');
  }

  return {
    filter,
    completion,
    dateRange: validateDateRange(options.dateRange),
  };
}

function getCardDate(card, field) {
  if (field === 'effective') {
    return card.due ?? card.start;
  }

  return card[field];
}

function isWithinDateRange(card, dateRange) {
  if (dateRange === null) {
    return true;
  }

  const value = getCardDate(card, dateRange.field);

  if (value === null) {
    return false;
  }

  const calendarDate = moment
    .parseZone(value, moment.ISO_8601, true)
    .tz(KYIV_TIMEZONE)
    .format('YYYY-MM-DD');

  return (
    (dateRange.from === undefined || calendarDate >= dateRange.from) &&
    (dateRange.to === undefined || calendarDate <= dateRange.to)
  );
}

function filterCards(cards, options) {
  return cards.filter((card) => {
    if (options.filter === 'open' && card.closed !== false) {
      return false;
    }

    if (options.filter === 'closed' && card.closed !== true) {
      return false;
    }

    if (options.completion === 'completed' && card.dueComplete !== true) {
      return false;
    }

    if (options.completion === 'incomplete' && card.dueComplete !== false) {
      return false;
    }

    return isWithinDateRange(card, options.dateRange);
  });
}

export class TrelloClient {
  #apiKey;
  #apiToken;
  #fetch;

  constructor(config, fetchImplementation = globalThis.fetch) {
    const trelloConfig = config?.trello;

    if (!isNonEmptyString(trelloConfig?.apiKey) || !isNonEmptyString(trelloConfig?.apiToken)) {
      throw new Error('TrelloClient requires config.trello.apiKey and config.trello.apiToken');
    }

    if (typeof fetchImplementation !== 'function') {
      throw new Error('TrelloClient requires a fetch implementation');
    }

    this.#apiKey = trelloConfig.apiKey;
    this.#apiToken = trelloConfig.apiToken;
    this.#fetch = fetchImplementation;
  }

  async #requestList(path, parameters, resourceName) {
    const url = new URL(`${TRELLO_API_BASE_URL}${path}`);

    for (const [name, value] of Object.entries(parameters)) {
      url.searchParams.set(name, value);
    }

    url.searchParams.set('key', this.#apiKey);
    url.searchParams.set('token', this.#apiToken);

    let response;

    try {
      response = await this.#fetch(url, {
        method: 'GET',
        headers: {
          accept: 'application/json',
        },
      });
    } catch {
      throw createTrelloClientError(
        'TRELLO_NETWORK_ERROR',
        'Trello request failed due to a network error',
      );
    }

    if (!response.ok) {
      throw createTrelloClientError(
        'TRELLO_HTTP_ERROR',
        `Trello request failed with HTTP status ${response.status}`,
        { status: response.status },
      );
    }

    let result;

    try {
      result = await response.json();
    } catch {
      throw createTrelloClientError(
        'TRELLO_INVALID_JSON',
        'Trello returned an invalid JSON response',
      );
    }

    if (!Array.isArray(result)) {
      if (
        result !== null &&
        typeof result === 'object' &&
        (typeof result.error === 'string' || typeof result.message === 'string')
      ) {
        throw createTrelloClientError('TRELLO_API_ERROR', 'Trello API rejected the request');
      }

      throw createTrelloClientError(
        'TRELLO_INVALID_RESPONSE',
        `Trello returned an invalid ${resourceName} response`,
      );
    }

    return result;
  }

  async #getCards(path, identifier, options = {}) {
    if (!isNonEmptyString(identifier)) {
      const identifierName = path === '/boards' ? 'boardId' : 'listId';
      throw new TypeError(`${identifierName} must be a non-empty string`);
    }

    const validatedOptions = validateOptions(options);
    const cards = await this.#requestList(
      `${path}/${encodeURIComponent(identifier.trim())}/cards`,
      {
        filter: validatedOptions.filter,
        fields: CARD_FIELDS,
      },
      'cards',
    );
    const validatedCards = cards.map(validateCard);

    try {
      return filterCards(validatedCards, validatedOptions);
    } catch {
      throw createTrelloClientError('TRELLO_FILTER_ERROR', 'Trello cards could not be filtered');
    }
  }

  async getBoardCards(boardId, options = {}) {
    return this.#getCards('/boards', boardId, options);
  }

  async getListCards(listId, options = {}) {
    return this.#getCards('/lists', listId, options);
  }

  async getBoardLists(boardId) {
    if (!isNonEmptyString(boardId)) {
      throw new TypeError('boardId must be a non-empty string');
    }

    const lists = await this.#requestList(
      `/boards/${encodeURIComponent(boardId.trim())}/lists`,
      {
        filter: 'all',
        fields: LIST_FIELDS,
      },
      'lists',
    );

    return lists.map(validateList);
  }
}
