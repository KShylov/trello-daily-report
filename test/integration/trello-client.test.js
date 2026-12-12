import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { TrelloClient } from '../../src/clients/trello-client.js';

const config = {
  trello: {
    apiKey: 'synthetic-integration-key',
    apiToken: 'synthetic-integration-token',
  },
};

const CARD_FIELDS = 'id,closed,name,desc,due,start,dueComplete,dateCompleted,idList';

function createCard(overrides = {}) {
  return {
    id: 'synthetic-integration-card',
    closed: false,
    name: 'Synthetic integration card',
    desc: 'Synthetic integration description',
    due: null,
    start: null,
    dueComplete: false,
    dateCompleted: null,
    idList: 'synthetic-integration-list',
    ...overrides,
  };
}

async function withMockServer(handler, callback) {
  const server = createServer(handler);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const { port } = server.address();
  const localFetch = (requestUrl, options) => {
    const trelloUrl = new URL(requestUrl);
    const localUrl = new URL(trelloUrl.pathname + trelloUrl.search, `http://127.0.0.1:${port}`);

    return fetch(localUrl, options);
  };

  try {
    await callback(localFetch);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

test('getBoardCards performs a real GET to the local server and parses requested open cards', async () => {
  let receivedRequest;

  await withMockServer(
    (request, response) => {
      receivedRequest = {
        method: request.method,
        url: new URL(request.url, 'http://127.0.0.1'),
        accept: request.headers.accept,
      };

      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify([createCard(), createCard({ closed: true })]));
    },
    async (localFetch) => {
      const client = new TrelloClient(config, localFetch);
      const cards = await client.getBoardCards('synthetic-integration-board', { filter: 'open' });

      assert.deepEqual(cards, [
        {
          id: 'synthetic-integration-card',
          closed: false,
          name: 'Synthetic integration card',
          desc: 'Synthetic integration description',
          due: null,
          start: null,
          dueComplete: false,
          dateCompleted: null,
          idList: 'synthetic-integration-list',
        },
      ]);
    },
  );

  assert.equal(receivedRequest.method, 'GET');
  assert.equal(receivedRequest.url.pathname, '/1/boards/synthetic-integration-board/cards');
  assert.deepEqual(Object.fromEntries(receivedRequest.url.searchParams), {
    filter: 'open',
    fields: CARD_FIELDS,
    key: 'synthetic-integration-key',
    token: 'synthetic-integration-token',
  });
  assert.equal(receivedRequest.accept, 'application/json');
});

test('getListCards calls the list endpoint and filters by completion and date', async () => {
  let receivedRequest;

  await withMockServer(
    (request, response) => {
      receivedRequest = {
        method: request.method,
        url: new URL(request.url, 'http://127.0.0.1'),
      };
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify([
          createCard({
            id: 'matching-card',
            dueComplete: true,
            due: '2026-12-10T10:00:00Z',
          }),
          createCard({
            id: 'non-matching-card',
            dueComplete: false,
            due: '2026-12-10T10:00:00Z',
          }),
        ]),
      );
    },
    async (localFetch) => {
      const client = new TrelloClient(config, localFetch);
      const cards = await client.getListCards('synthetic-integration-list', {
        completion: 'completed',
        dateRange: { from: '2026-12-10', to: '2026-12-10', field: 'due' },
      });

      assert.deepEqual(
        cards.map((card) => card.id),
        ['matching-card'],
      );
    },
  );

  assert.equal(receivedRequest.method, 'GET');
  assert.equal(receivedRequest.url.pathname, '/1/lists/synthetic-integration-list/cards');
  assert.equal(receivedRequest.url.searchParams.get('filter'), 'all');
  assert.equal(receivedRequest.url.searchParams.get('fields'), CARD_FIELDS);
});

test('getBoardLists calls the board lists endpoint with only required fields', async () => {
  let receivedRequest;

  await withMockServer(
    (request, response) => {
      receivedRequest = {
        method: request.method,
        url: new URL(request.url, 'http://127.0.0.1'),
      };
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify([
          {
            id: 'synthetic-integration-list',
            name: 'Synthetic integration list',
            closed: false,
            extra: 'not returned',
          },
        ]),
      );
    },
    async (localFetch) => {
      const client = new TrelloClient(config, localFetch);

      assert.deepEqual(await client.getBoardLists('synthetic-integration-board'), [
        {
          id: 'synthetic-integration-list',
          name: 'Synthetic integration list',
          closed: false,
        },
      ]);
    },
  );

  assert.equal(receivedRequest.method, 'GET');
  assert.equal(receivedRequest.url.pathname, '/1/boards/synthetic-integration-board/lists');
  assert.equal(receivedRequest.url.searchParams.get('filter'), 'all');
  assert.equal(receivedRequest.url.searchParams.get('fields'), 'id,name,closed');
});

test('getBoardCards reports a local HTTP error without exposing the response body', async () => {
  await withMockServer(
    (request, response) => {
      response.writeHead(500, { 'content-type': 'text/plain' });
      response.end('Synthetic integration description synthetic-integration-token');
    },
    async (localFetch) => {
      const client = new TrelloClient(config, localFetch);

      await assert.rejects(client.getBoardCards('synthetic-integration-board'), (error) => {
        assert.match(error.message, /HTTP status 500/);
        assert.doesNotMatch(error.message, /synthetic-integration-token/);
        assert.doesNotMatch(error.message, /Synthetic integration description/);
        return true;
      });
    },
  );
});

test('getBoardCards reports invalid JSON from the local server safely', async () => {
  await withMockServer(
    (request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('Synthetic integration description synthetic-integration-token');
    },
    async (localFetch) => {
      const client = new TrelloClient(config, localFetch);

      await assert.rejects(client.getBoardCards('synthetic-integration-board'), (error) => {
        assert.match(error.message, /invalid JSON response/);
        assert.doesNotMatch(error.message, /synthetic-integration-token/);
        assert.doesNotMatch(error.message, /Synthetic integration description/);
        return true;
      });
    },
  );
});
