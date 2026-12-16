import assert from 'node:assert/strict';
import test from 'node:test';
import { openDatabase, runMigrations } from '../../src/database/index.js';

function withDatabase(callback) {
  const database = openDatabase(':memory:');

  try {
    callback(database);
  } finally {
    database.close();
  }
}

test('creates the water-treatment tables and seeds Purolex PRC107E', () => {
  withDatabase((database) => {
    const tables = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .pluck()
      .all();

    assert.deepEqual(tables.filter((name) => name !== 'schema_migrations').sort(), [
      'reference_documents',
      'resin_properties',
      'resin_regeneration_parameters',
      'resins',
    ]);

    const resin = database
      .prepare('SELECT * FROM resins WHERE manufacturer = ? AND model = ?')
      .get('Purolex', 'PRC107E');
    const properties = database
      .prepare('SELECT * FROM resin_properties WHERE resin_id = ? ORDER BY property_code')
      .all(resin.id);
    const regenerationParameters = database
      .prepare(
        'SELECT * FROM resin_regeneration_parameters WHERE resin_id = ? ORDER BY parameter_code',
      )
      .all(resin.id);

    assert.equal(resin.resin_type, 'Сильнокислотный катионит');
    assert.equal(resin.structure, 'Гелевая');
    assert.equal(resin.ionic_form, 'Na+');
    assert.equal(resin.application, 'Умягчение воды');
    assert.equal(properties.length, 6);
    assert.equal(regenerationParameters.length, 5);
    assert.ok(properties.every((property) => property.status === 'verification_required'));
    assert.ok(
      regenerationParameters.every(
        (parameter) =>
          parameter.status === 'verification_required' && parameter.document_id === null,
      ),
    );
    assert.deepEqual(
      properties.map(({ property_code, value_min, value_max, unit }) => ({
        property_code,
        value_min,
        value_max,
        unit,
      })),
      [
        { property_code: 'bulk_density', value_min: 0.77, value_max: 0.87, unit: 'kg/L' },
        { property_code: 'moisture_content', value_min: 45, value_max: 50, unit: '%' },
        { property_code: 'particle_size', value_min: 0.4, value_max: 1.25, unit: 'mm' },
        { property_code: 'specific_gravity', value_min: 1.25, value_max: 1.29, unit: 'g/cm3' },
        { property_code: 'total_exchange_capacity', value_min: 1.9, value_max: null, unit: 'eq/L' },
        {
          property_code: 'uniformity_coefficient',
          value_min: null,
          value_max: 1.7,
          unit: 'dimensionless',
        },
      ],
    );
    assert.deepEqual(
      regenerationParameters.map(({ parameter_code, value_min, value_max, unit }) => ({
        parameter_code,
        value_min,
        value_max,
        unit,
      })),
      [
        { parameter_code: 'contact_time', value_min: 30, value_max: 60, unit: 'min' },
        {
          parameter_code: 'nacl_concentration',
          value_min: 8,
          value_max: 10,
          unit: '%',
        },
        {
          parameter_code: 'regenerant_feed_rate',
          value_min: 4,
          value_max: 6,
          unit: 'm/h',
        },
        {
          parameter_code: 'regenerant_volume_per_resin_volume',
          value_min: 1.5,
          value_max: 2,
          unit: 'L/L',
        },
        { parameter_code: 'rinse_rate', value_min: 10, value_max: 20, unit: 'm/h' },
      ],
    );
  });
});

test('enables foreign keys and rejects orphan references', () => {
  withDatabase((database) => {
    assert.equal(database.pragma('foreign_keys', { simple: true }), 1);
    assert.throws(
      () =>
        database
          .prepare(
            `INSERT INTO reference_documents (resin_id, title)
             VALUES (?, ?)`,
          )
          .run(-1, 'Invalid reference'),
      /FOREIGN KEY constraint failed/,
    );

    const resinId = database.prepare('SELECT id FROM resins LIMIT 1').pluck().get();
    assert.throws(
      () =>
        database
          .prepare(
            `INSERT INTO resin_properties (resin_id, property_code, status, document_id)
             VALUES (?, ?, ?, ?)`,
          )
          .run(resinId, 'invalid_document_reference', 'verification_required', -1),
      /FOREIGN KEY constraint failed/,
    );
  });
});

test('reapplying migrations and seed SQL does not duplicate records', () => {
  withDatabase((database) => {
    runMigrations(database);

    assert.equal(database.prepare('SELECT COUNT(*) FROM resins').pluck().get(), 1);
    assert.equal(database.prepare('SELECT COUNT(*) FROM resin_properties').pluck().get(), 6);
    assert.equal(
      database.prepare('SELECT COUNT(*) FROM resin_regeneration_parameters').pluck().get(),
      5,
    );
    assert.equal(database.prepare('SELECT COUNT(*) FROM schema_migrations').pluck().get(), 1);
  });
});
