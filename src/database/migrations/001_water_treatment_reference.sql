CREATE TABLE resins (
  id INTEGER PRIMARY KEY,
  manufacturer TEXT NOT NULL,
  model TEXT NOT NULL,
  resin_type TEXT NOT NULL,
  structure TEXT NOT NULL,
  ionic_form TEXT NOT NULL,
  application TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (manufacturer, model)
);

CREATE TABLE reference_documents (
  id INTEGER PRIMARY KEY,
  resin_id INTEGER NOT NULL REFERENCES resins (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  document_url TEXT,
  document_date TEXT,
  retrieved_at TEXT
);

CREATE TABLE resin_properties (
  id INTEGER PRIMARY KEY,
  resin_id INTEGER NOT NULL REFERENCES resins (id) ON DELETE CASCADE,
  property_code TEXT NOT NULL,
  value_min REAL,
  value_max REAL,
  value_numeric REAL,
  unit TEXT,
  status TEXT NOT NULL,
  document_id INTEGER REFERENCES reference_documents (id) ON DELETE SET NULL,
  notes TEXT,
  CHECK (value_min IS NULL OR value_max IS NULL OR value_min <= value_max)
);

CREATE TABLE resin_regeneration_parameters (
  id INTEGER PRIMARY KEY,
  resin_id INTEGER NOT NULL REFERENCES resins (id) ON DELETE CASCADE,
  parameter_code TEXT NOT NULL,
  value_min REAL,
  value_max REAL,
  unit TEXT,
  status TEXT NOT NULL,
  document_id INTEGER REFERENCES reference_documents (id) ON DELETE SET NULL,
  notes TEXT,
  CHECK (value_min IS NULL OR value_max IS NULL OR value_min <= value_max)
);

CREATE INDEX reference_documents_resin_id_idx ON reference_documents (resin_id);
CREATE INDEX resin_properties_resin_id_idx ON resin_properties (resin_id);
CREATE INDEX resin_properties_document_id_idx ON resin_properties (document_id);
CREATE INDEX resin_regeneration_parameters_resin_id_idx
  ON resin_regeneration_parameters (resin_id);
CREATE INDEX resin_regeneration_parameters_document_id_idx
  ON resin_regeneration_parameters (document_id);

INSERT INTO resins (
  manufacturer,
  model,
  resin_type,
  structure,
  ionic_form,
  application
)
VALUES (
  'Purolex',
  'PRC107E',
  'Сильнокислотный катионит',
  'Гелевая',
  'Na+',
  'Умягчение воды'
)
ON CONFLICT (manufacturer, model) DO NOTHING;

INSERT INTO resin_properties (
  resin_id,
  property_code,
  value_min,
  value_max,
  unit,
  status,
  notes
)
SELECT resin.id, property.property_code, property.value_min, property.value_max,
       property.unit, 'verification_required', NULL
FROM resins AS resin
JOIN (
  SELECT 'total_exchange_capacity' AS property_code, 1.9 AS value_min, NULL AS value_max, 'eq/L' AS unit
  UNION ALL SELECT 'moisture_content', 45, 50, '%'
  UNION ALL SELECT 'bulk_density', 0.77, 0.87, 'kg/L'
  UNION ALL SELECT 'specific_gravity', 1.25, 1.29, 'g/cm3'
  UNION ALL SELECT 'particle_size', 0.4, 1.25, 'mm'
  UNION ALL SELECT 'uniformity_coefficient', NULL, 1.7, 'dimensionless'
) AS property
WHERE resin.manufacturer = 'Purolex'
  AND resin.model = 'PRC107E'
  AND NOT EXISTS (
    SELECT 1
    FROM resin_properties AS existing
    WHERE existing.resin_id = resin.id
      AND existing.property_code = property.property_code
  );

INSERT INTO resin_regeneration_parameters (
  resin_id,
  parameter_code,
  value_min,
  value_max,
  unit,
  status,
  notes
)
SELECT resin.id, parameter.parameter_code, parameter.value_min, parameter.value_max,
       parameter.unit, 'verification_required',
       'Требует проверки по оригинальной документации; не является гарантированной настройкой клапана.'
FROM resins AS resin
JOIN (
  SELECT 'nacl_concentration' AS parameter_code, 8 AS value_min, 10 AS value_max, '%' AS unit
  UNION ALL SELECT 'regenerant_volume_per_resin_volume', 1.5, 2, 'L/L'
  UNION ALL SELECT 'contact_time', 30, 60, 'min'
  UNION ALL SELECT 'regenerant_feed_rate', 4, 6, 'm/h'
  UNION ALL SELECT 'rinse_rate', 10, 20, 'm/h'
) AS parameter
WHERE resin.manufacturer = 'Purolex'
  AND resin.model = 'PRC107E'
  AND NOT EXISTS (
    SELECT 1
    FROM resin_regeneration_parameters AS existing
    WHERE existing.resin_id = resin.id
      AND existing.parameter_code = parameter.parameter_code
  );