import assert from 'node:assert/strict';
import test from 'node:test';
import { TrelloClient } from '../../src/clients/trello-client.js';

const config = {
  trello: {
    apiKey: 'synthetic-api-key',
    apiToken: 'synthetic-api-token',
  },
};

const CARD_FIELDS = 'id,closed,name,desc,due,start,dueComplete,dateCompleted,idList';

function createResponse({ ok = true, status = 200, json }) {
  return {
    ok,
    status,
    json: async () => json,
  };
}

function createCard(overrides = {}) {
  return {
    id: 'synthetic-card-id',
    closed: false,
    name: 'Synthetic card name',
    desc: 'Synthetic card description',
    due: null,
    start: null,
    dueComplete: false,
    dateCompleted: null,
    idList: 'synthetic-list-id',
    ...overrides,
  };
}

test('getBoardCards defaults to all cards and sends a read-only request', async () => {
  let request;
  const client = new TrelloClient(config, async (url, options) => {
    request = { url: new URL(url), options };
    return createResponse({ json: [] });
  });

  await client.getBoardCards('synthetic-board-id');

  assert.equal(request.url.pathname, '/1/boards/synthetic-board-id/cards');
  assert.deepEqual(Object.fromEntries(request.url.searchParams), {
    filter: 'all',
    fields: CARD_FIELDS,
    key: 'synthetic-api-key',
    token: 'synthetic-api-token',
  });
  assert.equal(request.options.method, 'GET');
  assert.deepEqual(request.options.headers, { accept: 'application/json' });
  assert.equal('body' in request.options, false);
});

test('getBoardCards returns all card states with only requested fields', async () => {
  const openCard = createCard({
    due: '2026-12-10T09:00:00.000Z',
    start: '2026-12-09T09:00:00.000Z',
    unexpected: 'must not be returned',
  });
  const client = new TrelloClient(config, async () =>
    createResponse({
      json: [openCard, createCard({ id: 'synthetic-closed-id', closed: true })],
    }),
  );

  assert.deepEqual(await client.getBoardCards('synthetic-board-id'), [
    {
      id: 'synthetic-card-id',
      closed: false,
      name: 'Synthetic card name',
      desc: 'Synthetic card description',
      due: '2026-12-10T09:00:00.000Z',
      start: '2026-12-09T09:00:00.000Z',
      dueComplete: false,
      dateCompleted: null,
      idList: 'synthetic-list-id',
    },
    {
      id: 'synthetic-closed-id',
      closed: true,
      name: 'Synthetic card name',
      desc: 'Synthetic card description',
      due: null,
      start: null,
      dueComplete: false,
      dateCompleted: null,
      idList: 'synthetic-list-id',
    },
  ]);
});

test('optional card dates may be absent and are normalized to null', async () => {
  const card = createCard();
  delete card.due;
  delete card.start;
  delete card.dateCompleted;
  const client = new TrelloClient(config, async () => createResponse({ json: [card] }));

  assert.deepEqual(await client.getBoardCards('synthetic-board-id'), [
    {
      id: 'synthetic-card-id',
      closed: false,
      name: 'Synthetic card name',
      desc: 'Synthetic card description',
      due: null,
      start: null,
      dueComplete: false,
      dateCompleted: null,
      idList: 'synthetic-list-id',
    },
  ]);
});

test('optional card dates may explicitly be null', async () => {
  const client = new TrelloClient(config, async () =>
    createResponse({ json: [createCard({ due: null, start: null, dateCompleted: null })] }),
  );

  const [card] = await client.getBoardCards('synthetic-board-id');

  assert.equal(card.due, null);
  assert.equal(card.start, null);
  assert.equal(card.dateCompleted, null);
});

test('optional card dates accept valid ISO date-time strings', async () => {
  const dates = {
    due: '2026-12-10T09:00:00.000Z',
    start: '2026-12-09T08:30:00.000Z',
    dateCompleted: '2026-12-11T10:15:00.000Z',
  };
  const client = new TrelloClient(config, async () =>
    createResponse({ json: [createCard(dates)] }),
  );

  const [card] = await client.getBoardCards('synthetic-board-id');

  assert.deepEqual(
    Object.fromEntries(Object.keys(dates).map((field) => [field, card[field]])),
    dates,
  );
});

test('invalid optional card dates are rejected by validation', async () => {
  for (const field of ['due', 'start', 'dateCompleted']) {
    const client = new TrelloClient(config, async () =>
      createResponse({ json: [createCard({ [field]: 'not-a-valid-date' })] }),
    );

    await assert.rejects(client.getBoardCards('synthetic-board-id'), /invalid card/);
  }
});

test('dueComplete must be present as a boolean and preserves both valid values', async () => {
  for (const dueComplete of [true, false]) {
    const client = new TrelloClient(config, async () =>
      createResponse({ json: [createCard({ dueComplete })] }),
    );
    const [card] = await client.getBoardCards('synthetic-board-id');

    assert.equal(card.dueComplete, dueComplete);
  }

  const missingField = createCard();
  delete missingField.dueComplete;
  const missingFieldClient = new TrelloClient(config, async () =>
    createResponse({ json: [missingField] }),
  );

  await assert.rejects(missingFieldClient.getBoardCards('synthetic-board-id'), (error) => {
    assert.match(error.message, /invalid card/);
    assert.equal(error.code, 'TRELLO_INVALID_CARD');
    assert.equal(error.cardIndex, 0);
    assert.equal(error.field, 'dueComplete');
    return true;
  });
});

test('dueComplete rejects non-boolean values', async () => {
  for (const dueComplete of [null, 0, 'false']) {
    const client = new TrelloClient(config, async () =>
      createResponse({ json: [createCard({ dueComplete })] }),
    );

    await assert.rejects(client.getBoardCards('synthetic-board-id'), /invalid card/);
  }
});

test('getBoardCards uses the selected filter and locally excludes other card states', async () => {
  let requestUrl;
  const client = new TrelloClient(config, async (url) => {
    requestUrl = new URL(url);
    return createResponse({
      json: [createCard(), createCard({ id: 'closed-id', closed: true })],
    });
  });

  assert.equal((await client.getBoardCards('board-id', { filter: 'open' })).length, 1);
  assert.equal(requestUrl.searchParams.get('filter'), 'open');

  const closedClient = new TrelloClient(config, async (url) => {
    requestUrl = new URL(url);
    return createResponse({
      json: [createCard(), createCard({ id: 'closed-id', closed: true })],
    });
  });

  const closedCards = await closedClient.getBoardCards('board-id', { filter: 'closed' });

  assert.equal(requestUrl.searchParams.get('filter'), 'closed');
  assert.deepEqual(
    closedCards.map((card) => card.id),
    ['closed-id'],
  );
});

test('getListCards requests cards from the selected list with the shared options', async () => {
  let request;
  const client = new TrelloClient(config, async (url, options) => {
    request = { url: new URL(url), options };
    return createResponse({ json: [createCard()] });
  });

  const cards = await client.getListCards('synthetic-list-id', { completion: 'incomplete' });

  assert.equal(request.url.pathname, '/1/lists/synthetic-list-id/cards');
  assert.equal(request.url.searchParams.get('filter'), 'all');
  assert.equal(request.url.searchParams.get('fields'), CARD_FIELDS);
  assert.equal(request.options.method, 'GET');
  assert.equal(cards.length, 1);
});

test('getBoardLists requests and returns only required list fields', async () => {
  let request;
  const client = new TrelloClient(config, async (url, options) => {
    request = { url: new URL(url), options };
    return createResponse({
      json: [
        {
          id: 'synthetic-list-id',
          name: 'Synthetic list',
          closed: false,
          cards: ['not returned'],
        },
      ],
    });
  });

  assert.deepEqual(await client.getBoardLists('synthetic-board-id'), [
    { id: 'synthetic-list-id', name: 'Synthetic list', closed: false },
  ]);
  assert.equal(request.url.pathname, '/1/boards/synthetic-board-id/lists');
  assert.equal(request.url.searchParams.get('filter'), 'all');
  assert.equal(request.url.searchParams.get('fields'), 'id,name,closed');
  assert.equal(request.options.method, 'GET');
});

test('completion filtering uses dueComplete and supports all, completed, and incomplete', async () => {
  const cards = [
    createCard({ id: 'completed', dueComplete: true, closed: false }),
    createCard({ id: 'incomplete', dueComplete: false, closed: true }),
  ];
  const client = new TrelloClient(config, async () => createResponse({ json: cards }));

  assert.deepEqual(
    (await client.getBoardCards('board-id', { completion: 'completed' })).map((card) => card.id),
    ['completed'],
  );
  assert.deepEqual(
    (await client.getBoardCards('board-id', { completion: 'incomplete' })).map((card) => card.id),
    ['incomplete'],
  );
  assert.equal((await client.getBoardCards('board-id', { completion: 'all' })).length, 2);
});

test('dateRange due filters inclusive Kyiv calendar dates', async () => {
  const cards = [
    createCard({ id: 'lower-bound', due: '2026-11-30T22:00:00Z' }),
    createCard({ id: 'upper-bound', due: '2026-12-31T21:59:59Z' }),
    createCard({ id: 'outside', due: '2026-12-31T22:00:00Z' }),
    createCard({ id: 'no-due', due: null }),
  ];
  const client = new TrelloClient(config, async () => createResponse({ json: cards }));

  assert.deepEqual(
    (
      await client.getBoardCards('board-id', {
        dateRange: { from: '2026-12-01', to: '2026-12-31', field: 'due' },
      })
    ).map((card) => card.id),
    ['lower-bound', 'upper-bound'],
  );
});

test('dateRange start filters on the start field only', async () => {
  const cards = [
    createCard({ id: 'start-match', start: '2026-12-15T10:00:00Z' }),
    createCard({ id: 'due-only', due: '2026-12-15T10:00:00Z' }),
    createCard({ id: 'start-missing', start: null }),
  ];
  const client = new TrelloClient(config, async () => createResponse({ json: cards }));

  assert.deepEqual(
    (
      await client.getBoardCards('board-id', {
        dateRange: { from: '2026-12-15', to: '2026-12-15', field: 'start' },
      })
    ).map((card) => card.id),
    ['start-match'],
  );
});

test('dateRange effective uses due before start and start only when due is absent', async () => {
  const cards = [
    createCard({
      id: 'due-priority',
      due: '2026-12-20T10:00:00Z',
      start: '2026-12-10T10:00:00Z',
    }),
    createCard({ id: 'start-fallback', due: null, start: '2026-12-10T10:00:00Z' }),
    createCard({ id: 'no-effective-date', due: null, start: null }),
  ];
  const client = new TrelloClient(config, async () => createResponse({ json: cards }));

  assert.deepEqual(
    (
      await client.getBoardCards('board-id', {
        dateRange: { from: '2026-12-10', to: '2026-12-10', field: 'effective' },
      })
    ).map((card) => card.id),
    ['start-fallback'],
  );
});

test('dateRange supports only a from bound, only a to bound, and no active bounds', async () => {
  const cards = [
    createCard({ id: 'before', due: '2026-12-09T21:00:00Z' }),
    createCard({ id: 'on', due: '2026-12-10T12:00:00Z' }),
    createCard({ id: 'after', due: '2026-12-11T12:00:00Z' }),
  ];
  const client = new TrelloClient(config, async () => createResponse({ json: cards }));

  assert.deepEqual(
    (
      await client.getBoardCards('board-id', {
        dateRange: { from: '2026-12-10', field: 'due' },
      })
    ).map((card) => card.id),
    ['on', 'after'],
  );
  assert.deepEqual(
    (
      await client.getBoardCards('board-id', {
        dateRange: { to: '2026-12-10', field: 'due' },
      })
    ).map((card) => card.id),
    ['before', 'on'],
  );
  assert.equal(
    (
      await client.getBoardCards('board-id', {
        dateRange: { field: 'due' },
      })
    ).length,
    3,
  );
});

test('filters can be combined in one request', async () => {
  const cards = [
    createCard({
      id: 'included',
      closed: false,
      dueComplete: true,
      due: '2026-12-10T10:00:00Z',
    }),
    createCard({
      id: 'wrong-state',
      closed: true,
      dueComplete: true,
      due: '2026-12-10T10:00:00Z',
    }),
    createCard({
      id: 'wrong-completion',
      closed: false,
      dueComplete: false,
      due: '2026-12-10T10:00:00Z',
    }),
    createCard({
      id: 'wrong-date',
      closed: false,
      dueComplete: true,
      due: '2026-12-11T10:00:00Z',
    }),
  ];
  const client = new TrelloClient(config, async () => createResponse({ json: cards }));

  assert.deepEqual(
    (
      await client.getListCards('list-id', {
        filter: 'open',
        completion: 'completed',
        dateRange: { from: '2026-12-10', to: '2026-12-10', field: 'due' },
      })
    ).map((card) => card.id),
    ['included'],
  );
});

test('rejects invalid filters, dates, and reversed date ranges before fetching', async () => {
  let fetchCalls = 0;
  const client = new TrelloClient(config, async () => {
    fetchCalls += 1;
    return createResponse({ json: [] });
  });
  const invalidOptions = [
    { filter: 'archived' },
    { completion: 'done' },
    { dateRange: { from: '2026-02-30', field: 'due' } },
    { dateRange: { to: '2026-1-01', field: 'due' } },
    { dateRange: { field: 'invalid' } },
    { dateRange: { from: '2026-12-02', to: '2026-12-01', field: 'due' } },
    { dateRange: { from: null, field: 'due' } },
    null,
  ];

  for (const options of invalidOptions) {
    await assert.rejects(client.getBoardCards('board-id', options));
  }

  assert.equal(fetchCalls, 0);
});

test('rejects invalid card dates without exposing card content', async () => {
  const client = new TrelloClient(config, async () =>
    createResponse({
      json: [createCard({ due: 'Synthetic card description' })],
    }),
  );

  await assert.rejects(client.getBoardCards('board-id'), (error) => {
    assert.match(error.message, /invalid card/);
    assert.doesNotMatch(error.message, /Synthetic card description/);
    return true;
  });
});

test('getBoardCards rejects network errors without exposing request data', async () => {
  const client = new TrelloClient(config, async () => {
    throw new Error(
      'synthetic-api-key synthetic-api-token https://api.trello.com/Synthetic card name Synthetic card description',
    );
  });

  await assert.rejects(client.getBoardCards('synthetic-board-id'), (error) => {
    assert.match(error.message, /network error/);
    assert.doesNotMatch(error.message, /synthetic-api-key|synthetic-api-token/);
    assert.doesNotMatch(error.message, /https?:\/\//);
    assert.doesNotMatch(error.message, /Synthetic card name|Synthetic card description/);
    return true;
  });
});

test('getBoardCards reports HTTP errors without reading or exposing the response body', async () => {
  let jsonCalled = false;
  const client = new TrelloClient(config, async () => ({
    ok: false,
    status: 403,
    json: async () => {
      jsonCalled = true;
      return { message: 'Synthetic card description synthetic-api-token' };
    },
  }));

  await assert.rejects(client.getBoardCards('synthetic-board-id'), (error) => {
    assert.match(error.message, /HTTP status 403/);
    assert.doesNotMatch(error.message, /synthetic-api-key|synthetic-api-token/);
    assert.doesNotMatch(error.message, /Synthetic card description/);
    return true;
  });
  assert.equal(jsonCalled, false);
});

test('getBoardCards reports Trello API errors without exposing the API message', async () => {
  const client = new TrelloClient(config, async () =>
    createResponse({
      json: {
        error: 'synthetic-api-token',
        message: 'Synthetic card description',
      },
    }),
  );

  await assert.rejects(client.getBoardCards('synthetic-board-id'), (error) => {
    assert.match(error.message, /Trello API rejected the request/);
    assert.doesNotMatch(error.message, /synthetic-api-key|synthetic-api-token/);
    assert.doesNotMatch(error.message, /Synthetic card description/);
    assert.doesNotMatch(error.message, /https?:\/\//);
    return true;
  });
});

test('getBoardCards reports invalid JSON without exposing the parser error', async () => {
  const client = new TrelloClient(config, async () => ({
    ok: true,
    status: 200,
    json: async () => {
      throw new Error('Synthetic card description synthetic-api-token');
    },
  }));

  await assert.rejects(client.getBoardCards('synthetic-board-id'), (error) => {
    assert.match(error.message, /invalid JSON response/);
    assert.doesNotMatch(error.message, /synthetic-api-token|Synthetic card description/);
    return true;
  });
});

test('getBoardCards rejects malformed response structures without exposing card data', async () => {
  const malformedResponses = [
    { cards: [createCard()] },
    [createCard({ closed: 'false' })],
    [createCard({ name: 123 })],
  ];

  for (const json of malformedResponses) {
    const client = new TrelloClient(config, async () => createResponse({ json }));

    await assert.rejects(client.getBoardCards('synthetic-board-id'), (error) => {
      assert.match(error.message, /invalid/);
      assert.doesNotMatch(error.message, /Synthetic card name|Synthetic card description/);
      return true;
    });
  }
});

test('getBoardCards requires a board ID without exposing credentials', async () => {
  const client = new TrelloClient(config, async () => createResponse({ json: [] }));

  await assert.rejects(client.getBoardCards(' '), (error) => {
    assert.match(error.message, /boardId must be a non-empty string/);
    assert.doesNotMatch(error.message, /synthetic-api-key|synthetic-api-token/);
    return true;
  });
});
