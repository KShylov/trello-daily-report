const STAGES = {
  arguments: 'разбор аргументов',
  configuration: 'загрузка конфигурации',
  cards: 'получение карточек из Trello',
  output: 'вывод диагностического результата',
};

const ERROR_DETAILS = {
  TRELLO_NETWORK_ERROR: {
    stage: 'cards',
    category: 'сетевая ошибка',
  },
  TRELLO_HTTP_ERROR: {
    stage: 'cards',
    category: 'HTTP ошибка',
  },
  TRELLO_INVALID_JSON: {
    stage: 'response',
    category: 'некорректный JSON ответа API',
  },
  TRELLO_API_ERROR: {
    stage: 'response',
    category: 'ошибка Trello API',
  },
  TRELLO_INVALID_RESPONSE: {
    stage: 'response',
    category: 'некорректная структура ответа API',
  },
  TRELLO_INVALID_CARD: {
    stage: 'validation',
    category: 'ошибка валидации карточки',
  },
  TRELLO_FILTER_ERROR: {
    stage: 'filters',
    category: 'ошибка применения фильтров',
  },
};

const INTERNAL_STAGES = {
  response: 'разбор ответа API',
  validation: 'валидация карточек',
  filters: 'применение фильтров',
};

const CARD_FIELDS = new Set([
  'card',
  'id',
  'closed',
  'name',
  'desc',
  'due',
  'start',
  'dueComplete',
  'dateCompleted',
  'idList',
]);

function isSafeHttpStatus(status) {
  return Number.isInteger(status) && status >= 100 && status <= 599;
}

export function formatSafeTrelloCheckError(stage, error) {
  const knownCode = Object.hasOwn(ERROR_DETAILS, error?.code) ? error.code : undefined;
  const errorDetails = knownCode === undefined ? undefined : ERROR_DETAILS[knownCode];
  const fallbackStage = Object.hasOwn(STAGES, stage) ? stage : 'cards';
  const resolvedStage = errorDetails?.stage ?? fallbackStage;
  const stageName = INTERNAL_STAGES[resolvedStage] ?? STAGES[resolvedStage];
  const category =
    errorDetails?.category ??
    {
      arguments: 'недопустимые аргументы',
      configuration: 'ошибка конфигурации',
      cards: 'ошибка получения карточек',
      output: 'ошибка вывода результата',
    }[resolvedStage];
  const details = [`этап: ${stageName}`, `категория: ${category}`];

  if (errorDetails !== undefined) {
    details.push(`код: ${knownCode}`);
  }

  if (error?.code === 'TRELLO_HTTP_ERROR' && isSafeHttpStatus(error.status)) {
    details.push(`HTTP status: ${error.status}`);
  }

  if (error?.code === 'TRELLO_INVALID_CARD') {
    if (Number.isInteger(error.cardIndex) && error.cardIndex >= 0) {
      details.push(`индекс карточки: ${error.cardIndex}`);
    }

    if (CARD_FIELDS.has(error.field)) {
      details.push(`поле: ${error.field}`);
    }
  }

  return `Ошибка проверки Trello (${details.join('; ')}).\n`;
}
