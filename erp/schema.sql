PRAGMA foreign_keys=ON;
PRAGMA journal_mode=WAL;
PRAGMA synchronous=FULL;
PRAGMA busy_timeout=5000;

CREATE TABLE IF NOT EXISTS items (
  sku TEXT PRIMARY KEY, name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('raw','assembly','finished')),
  uom TEXT NOT NULL REFERENCES units(code), standard INTEGER NOT NULL CHECK(standard>=0),
  minimum INTEGER NOT NULL CHECK(minimum>=0),
  method TEXT NOT NULL CHECK(method IN ('average','fifo')), recipe TEXT
) STRICT;
CREATE TABLE IF NOT EXISTS units (code TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS warehouses (
  code TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, location TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS currencies (code TEXT PRIMARY KEY, decimals INTEGER NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS centers (code TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS partners (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('customer','supplier')),
  name TEXT NOT NULL, credit_days INTEGER NOT NULL CHECK(credit_days BETWEEN 0 AND 180)
) STRICT;
CREATE TABLE IF NOT EXISTS prices (
  sku TEXT PRIMARY KEY REFERENCES items(sku), cents INTEGER NOT NULL CHECK(cents>=0)
) STRICT;
CREATE TABLE IF NOT EXISTS boms (
  sku TEXT REFERENCES items(sku), version INTEGER NOT NULL,
  routing TEXT NOT NULL, minutes INTEGER NOT NULL CHECK(minutes>=0),
  rate INTEGER NOT NULL CHECK(rate>=0), PRIMARY KEY(sku,version)
) STRICT;
CREATE TABLE IF NOT EXISTS bom_lines (
  sku TEXT, version INTEGER, component TEXT REFERENCES items(sku),
  qty INTEGER NOT NULL CHECK(qty>0), PRIMARY KEY(sku,version,component),
  FOREIGN KEY(sku,version) REFERENCES boms(sku,version)
) STRICT;
CREATE TABLE IF NOT EXISTS docs (
  id TEXT PRIMARY KEY, type TEXT NOT NULL CHECK(type IN ('quote','sale','request','supplier_quote','purchase','production')),
  state TEXT NOT NULL CHECK(state IN ('draft','quoted','confirmed','approved','partial','released','running','closed')),
  partner TEXT REFERENCES partners(id), sku TEXT NOT NULL REFERENCES items(sku),
  qty INTEGER NOT NULL CHECK(qty>0), price INTEGER NOT NULL CHECK(price>=0),
  tax_bp INTEGER NOT NULL DEFAULT 0 CHECK(tax_bp BETWEEN 0 AND 10000),
  due TEXT NOT NULL, source TEXT REFERENCES docs(id), bom_version INTEGER,
  executed INTEGER NOT NULL DEFAULT 0 CHECK(executed>=0), scrap INTEGER NOT NULL DEFAULT 0 CHECK(scrap>=0),
  minutes INTEGER NOT NULL DEFAULT 0 CHECK(minutes>=0),
  wip_cost INTEGER NOT NULL DEFAULT 0 CHECK(wip_cost>=0), actual_cost INTEGER,
  planned_cost INTEGER, rate INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS lots (
  id TEXT PRIMARY KEY, sku TEXT NOT NULL REFERENCES items(sku), code TEXT NOT NULL,
  warehouse TEXT NOT NULL REFERENCES warehouses(code), at TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK(qty>=0), UNIQUE(sku,warehouse,code)
) STRICT;
CREATE TABLE IF NOT EXISTS moves (
  id TEXT PRIMARY KEY, lot TEXT NOT NULL REFERENCES lots(id), kind TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK(qty<>0), amount INTEGER NOT NULL, doc TEXT REFERENCES docs(id), at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS moves_lot ON moves(lot);
CREATE TABLE IF NOT EXISTS fifo_layers (
  seq INTEGER PRIMARY KEY, lot TEXT NOT NULL REFERENCES lots(id),
  qty INTEGER NOT NULL CHECK(qty>=0), amount INTEGER NOT NULL CHECK(amount>=0)
) STRICT;
CREATE TABLE IF NOT EXISTS reservations (
  doc TEXT REFERENCES docs(id), lot TEXT REFERENCES lots(id), qty INTEGER NOT NULL CHECK(qty>=0),
  PRIMARY KEY(doc,lot)
) STRICT;
CREATE TABLE IF NOT EXISTS vouchers (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('AR','AP')),
  doc TEXT NOT NULL REFERENCES docs(id), number TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty>0),
  net INTEGER NOT NULL, tax INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0 CHECK(paid>=0),
  due TEXT NOT NULL, at TEXT NOT NULL, CHECK(paid<=net+tax), UNIQUE(doc,number)
) STRICT;
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY, voucher TEXT NOT NULL REFERENCES vouchers(id), amount INTEGER NOT NULL CHECK(amount>0),
  bank_ref TEXT UNIQUE, at TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS journal (
  id TEXT PRIMARY KEY, reference TEXT NOT NULL, at TEXT NOT NULL, actor TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS journal_lines (
  journal TEXT NOT NULL REFERENCES journal(id), account TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK(amount<>0)
) STRICT;
CREATE TABLE IF NOT EXISTS audit (
  seq INTEGER PRIMARY KEY, at TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, entity TEXT NOT NULL,
  before_json TEXT NOT NULL CHECK(json_valid(before_json)), after_json TEXT NOT NULL CHECK(json_valid(after_json)),
  previous TEXT NOT NULL, hash TEXT NOT NULL
) STRICT;
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT,'Auditoría de solo anexado'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT,'Auditoría de solo anexado'); END;
CREATE TRIGGER IF NOT EXISTS movements_no_update BEFORE UPDATE ON moves BEGIN SELECT RAISE(ABORT,'Kardex de solo anexado'); END;
CREATE TRIGGER IF NOT EXISTS movements_no_delete BEFORE DELETE ON moves BEGIN SELECT RAISE(ABORT,'Kardex de solo anexado'); END;
CREATE TRIGGER IF NOT EXISTS journal_lines_no_update BEFORE UPDATE ON journal_lines BEGIN SELECT RAISE(ABORT,'Libro mayor de solo anexado'); END;
CREATE TRIGGER IF NOT EXISTS journal_lines_no_delete BEFORE DELETE ON journal_lines BEGIN SELECT RAISE(ABORT,'Libro mayor de solo anexado'); END;
CREATE TABLE IF NOT EXISTS inbox (
  source TEXT NOT NULL, id TEXT NOT NULL, content_hash TEXT NOT NULL, result TEXT NOT NULL, at TEXT NOT NULL,
  PRIMARY KEY(source,id)
) STRICT;
CREATE TABLE IF NOT EXISTS outbox (
  id TEXT PRIMARY KEY, doc TEXT NOT NULL UNIQUE REFERENCES docs(id), payload TEXT NOT NULL CHECK(json_valid(payload)),
  at TEXT NOT NULL, acknowledged TEXT
) STRICT;
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, username TEXT NOT NULL, expires INTEGER NOT NULL) STRICT;
