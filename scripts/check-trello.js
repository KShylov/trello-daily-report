import { formatSafeTrelloCheckError } from './trello-check-diagnostics.js';

const FILTER_VALUES = new Set(['all', 'open', 'closed']);
const COMPLETION_VALUES = new Set(['all', 'completed', 'incomplete']);

function parseOptions(args) {
  const options = { filter: 'all', completion: 'all' };
  const seen = new Set();

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    const separatorIndex = argument.indexOf('=');
    const optionName = separatorIndex === -1 ? argument : argument.slice(0, separatorIndex);
    const optionValue =
      separatorIndex === -1 ? args[index + 1] : argument.slice(separatorIndex + 1);

    if (optionName !== '--filter' && optionName !== '--completion') {
      throw new TypeError('Supported options are --filter and --completion');
    }

    if (seen.has(optionName)) {
      throw new TypeError(`${optionName} may only be specified once`);
    }
    seen.add(optionName);

    if (optionValue === undefined || optionValue.startsWith('--')) {
      const allowedValues =
        optionName === '--filter' ? 'all, open, closed' : 'all, completed, incomplete';
      throw new TypeError(`${optionName} requires a value (${allowedValues})`);
    }

    const allowedValues = optionName === '--filter' ? FILTER_VALUES : COMPLETION_VALUES;

    if (!allowedValues.has(optionValue)) {
      const allowed = [...allowedValues].join(', ');
      throw new TypeError(`${optionName} must be one of: ${allowed}`);
    }

    options[optionName.slice(2)] = optionValue;

    if (separatorIndex === -1) {
      index += 1;
    }
  }

  return options;
}

function formatCardDate(value) {
  return value ?? 'нет';
}

async function main() {
  let options;

  try {
    options = parseOptions(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(formatSafeTrelloCheckError('arguments', error));
    process.exitCode = 1;
    return;
  }

  let config;

  try {
    ({ config } = await import('../src/config/index.js'));
  } catch (error) {
    process.stderr.write(formatSafeTrelloCheckError('configuration', error));
    process.exitCode = 1;
    return;
  }

  let cards;

  try {
    const { TrelloClient } = await import('../src/clients/trello-client.js');
    const trelloClient = new TrelloClient(config);
    cards = await trelloClient.getListCards(config.trello.listId, options);
  } catch (error) {
    process.stderr.write(formatSafeTrelloCheckError('cards', error));
    process.exitCode = 1;
    return;
  }

  try {
    process.stdout.write(`Карточек после фильтрации: ${cards.length}\n`);

    for (const [index, card] of cards.entries()) {
      process.stdout.write(
        `${index + 1}. ID: ${card.id}; статус: ${card.closed ? 'закрыта' : 'открыта'}; ` +
          `выполнение: ${card.dueComplete ? 'выполнена' : 'не выполнена'}; ` +
          `Due Date: ${formatCardDate(card.due)}; Start Date: ${formatCardDate(card.start)}; ` +
          `дата выполнения: ${formatCardDate(card.dateCompleted)}\n`,
      );
    }
  } catch (error) {
    process.stderr.write(formatSafeTrelloCheckError('output', error));
    process.exitCode = 1;
  }
}

await main();
