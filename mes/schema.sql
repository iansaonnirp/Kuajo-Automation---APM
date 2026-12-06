PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = FULL;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS plant (
  id TEXT PRIMARY KEY,
  parent TEXT REFERENCES plant(id),
  kind TEXT NOT NULL CHECK (kind IN ('enterprise','site','area','center','unit')),
  name TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS recipes (
  code TEXT NOT NULL,
  version INTEGER NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL REFERENCES plant(id),
  cycle_ms INTEGER NOT NULL CHECK (cycle_ms > 0),
  parameters TEXT NOT NULL CHECK (json_valid(parameters)),
  checks TEXT NOT NULL CHECK (json_valid(checks)),
  PRIMARY KEY (code, version)
) STRICT;
CREATE TABLE IF NOT EXISTS shifts (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  start_ms INTEGER NOT NULL,
  end_ms INTEGER NOT NULL CHECK (end_ms > start_ms)
) STRICT;
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  external_system TEXT,
  external_id TEXT,
  recipe TEXT NOT NULL,
  recipe_version INTEGER NOT NULL,
  snapshot TEXT NOT NULL CHECK (json_valid(snapshot)),
  unit TEXT NOT NULL REFERENCES plant(id),
  target INTEGER NOT NULL CHECK (target > 0),
  shift TEXT NOT NULL REFERENCES shifts(id),
  status TEXT NOT NULL CHECK (status IN ('draft','released','executing','executed','closed','cancelled')),
  batch_state TEXT NOT NULL CHECK (batch_state IN ('idle','running','held','complete','aborted')),
  disposition TEXT NOT NULL DEFAULT 'pending' CHECK (disposition IN ('pending','quarantine','released','rejected')),
  batch_id TEXT NOT NULL UNIQUE,
  good INTEGER NOT NULL DEFAULT 0 CHECK (good >= 0),
  scrap INTEGER NOT NULL DEFAULT 0 CHECK (scrap >= 0),
  created_ms INTEGER NOT NULL,
  started_ms INTEGER,
  ended_ms INTEGER,
  FOREIGN KEY (recipe, recipe_version) REFERENCES recipes(code, version),
  UNIQUE (external_system, external_id)
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS one_active_per_unit ON orders(unit) WHERE status = 'executing';
CREATE TABLE IF NOT EXISTS lots (
  id TEXT PRIMARY KEY,
  material TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('input','output')),
  order_id TEXT REFERENCES orders(id) UNIQUE,
  amount REAL NOT NULL CHECK (amount >= 0),
  uom TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS consumptions (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  lot_id TEXT NOT NULL REFERENCES lots(id),
  quantity REAL NOT NULL CHECK (quantity > 0),
  created_ms INTEGER NOT NULL,
  UNIQUE (order_id, lot_id)
) STRICT;
CREATE TABLE IF NOT EXISTS inspections (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  point TEXT NOT NULL,
  value REAL NOT NULL,
  passed INTEGER NOT NULL CHECK (passed IN (0,1)),
  actor TEXT NOT NULL,
  note TEXT NOT NULL,
  created_ms INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS production_counts (
  id INTEGER PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  at_ms INTEGER NOT NULL,
  good INTEGER NOT NULL CHECK (good >= 0),
  scrap INTEGER NOT NULL CHECK (scrap >= 0)
) STRICT;
CREATE INDEX IF NOT EXISTS counts_time ON production_counts(at_ms);
CREATE TABLE IF NOT EXISTS assets (
  unit TEXT PRIMARY KEY REFERENCES plant(id),
  status TEXT NOT NULL CHECK (status IN ('available','running','setup','down')),
  last_ms INTEGER,
  temperature REAL,
  ph REAL,
  weight REAL,
  alarm TEXT
) STRICT;
CREATE TABLE IF NOT EXISTS stops (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  start_ms INTEGER NOT NULL,
  end_ms INTEGER CHECK (end_ms >= start_ms),
  reason TEXT NOT NULL
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS one_open_stop ON stops(order_id) WHERE end_ms IS NULL;
CREATE TABLE IF NOT EXISTS inbox (
  id TEXT NOT NULL,
  source TEXT NOT NULL,
  observed_ms INTEGER NOT NULL,
  received_ms INTEGER NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  PRIMARY KEY (source,id)
) STRICT;
CREATE TABLE IF NOT EXISTS outbox (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  actor TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('start','hold','resume','complete','abort')),
  status TEXT NOT NULL CHECK (status IN ('pending','applied','expired','rejected')),
  created_ms INTEGER NOT NULL,
  expires_ms INTEGER NOT NULL,
  note TEXT NOT NULL,
  result TEXT
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS one_pending_per_order ON outbox(order_id) WHERE status='pending';
CREATE TABLE IF NOT EXISTS audit (
  seq INTEGER PRIMARY KEY,
  at_ms INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  detail TEXT NOT NULL CHECK (json_valid(detail)),
  prior TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE
) STRICT;
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN
  SELECT RAISE(ABORT, 'Registro de auditoría de solo anexado');
END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN
  SELECT RAISE(ABORT, 'Registro de auditoría de solo anexado');
END;
CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  expires_ms INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS integration_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  order_id TEXT NOT NULL REFERENCES orders(id),
  created_ms INTEGER NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload))
) STRICT;
-- Integración ERP ↔ MES: lotes reservados por el ERP, reservas por orden, avance enviado y entregas
CREATE TABLE IF NOT EXISTS erp_lots (
  lot_id TEXT PRIMARY KEY REFERENCES lots(id),
  erp_lot TEXT NOT NULL UNIQUE,
  sku TEXT NOT NULL,
  uom TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS erp_reservations (
  order_id TEXT NOT NULL REFERENCES orders(id),
  lot_id TEXT NOT NULL REFERENCES erp_lots(lot_id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (order_id, lot_id)
) STRICT;
CREATE TABLE IF NOT EXISTS erp_progress (
  order_id TEXT PRIMARY KEY REFERENCES orders(id),
  good INTEGER NOT NULL,
  scrap INTEGER NOT NULL,
  minutes INTEGER NOT NULL,
  sent_ms INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS erp_deliveries (
  event_id TEXT PRIMARY KEY REFERENCES integration_events(id),
  status TEXT NOT NULL CHECK (status IN ('delivered','failed')),
  attempts INTEGER NOT NULL,
  updated_ms INTEGER NOT NULL,
  result TEXT
) STRICT;
