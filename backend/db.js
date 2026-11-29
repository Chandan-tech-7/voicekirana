/**
 * db.js — SQLite via sql.js (pure JavaScript, no native build needed)
 * Persists to data/kirana.db as a binary file on each write.
 */

const initSqlJs = require('sql.js');
const fs        = require('fs');
const path      = require('path');

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'kirana.db');

let _db   = null;
let _SQL  = null;

/** Save the in-memory DB to disk. Call after every write. */
function persist() {
  if (!_db) return;
  const data = _db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

/**
 * Returns the sql.js Database instance.
 * Must be called after init() resolves.
 */
function getDb() { return _db; }

/**
 * Thin wrapper to mimic better-sqlite3's synchronous API:
 *   db.prepare(sql).run(...params)
 *   db.prepare(sql).get(...params)
 *   db.prepare(sql).all(...params)
 */
function prepare(sql) {
  return {
    run(...params) {
      _db.run(sql, params);
      persist();
      // Return lastInsertRowid
      const row = _db.exec('SELECT last_insert_rowid() as id')[0];
      return { lastInsertRowid: row ? row.values[0][0] : null };
    },
    get(...params) {
      const stmt    = _db.prepare(sql);
      stmt.bind(params);
      if (stmt.step()) {
        const cols = stmt.getColumnNames();
        const vals = stmt.get();
        stmt.free();
        const obj = {};
        cols.forEach((c, i) => { obj[c] = vals[i]; });
        return obj;
      }
      stmt.free();
      return undefined;
    },
    all(...params) {
      const result  = _db.exec(sql, params);
      if (!result.length) return [];
      const { columns, values } = result[0];
      return values.map(row => {
        const obj = {};
        columns.forEach((c, i) => { obj[c] = row[i]; });
        return obj;
      });
    }
  };
}

function exec(sql) {
  _db.run(sql);
  persist();
}

const seedProducts = [
  { name: 'Maggi Noodles',      aliases: ['maggi','noodles','మేగీ','నూడిల్స్'],             unit: 'packet', buy: 12,  sell: 14  },
  { name: 'Parle-G Biscuit',    aliases: ['parle g','parle','biscuit','పార్లే','బిస్కెట్'],  unit: 'packet', buy: 5,   sell: 6   },
  { name: 'Surf Excel',         aliases: ['surf','surf excel','detergent','సర్ఫ్'],          unit: 'kg',     buy: 85,  sell: 100 },
  { name: 'Tata Salt',          aliases: ['salt','tata salt','uppu','ఉప్పు'],                unit: 'kg',     buy: 20,  sell: 25  },
  { name: 'Aashirvaad Atta',    aliases: ['atta','flour','aashirvaad','గోధుమ పిండి'],        unit: 'kg',     buy: 35,  sell: 42  },
  { name: 'Colgate Toothpaste', aliases: ['colgate','toothpaste','paste','కోల్గేట్'],        unit: 'tube',   buy: 45,  sell: 55  },
  { name: 'Fortune Oil',        aliases: ['oil','fortune','cooking oil','నూనె'],             unit: 'litre',  buy: 130, sell: 150 },
  { name: 'Lays Chips',         aliases: ['lays','chips','లేస్','చిప్స్'],                   unit: 'packet', buy: 10,  sell: 12  },
  { name: 'Red Label Tea',      aliases: ['tea','chai','red label','చాయ్','తేనీరు'],          unit: 'packet', buy: 85,  sell: 100 },
  { name: 'Lifebuoy Soap',      aliases: ['soap','lifebuoy','సబ్బు'],                        unit: 'bar',    buy: 30,  sell: 38  }
];

async function init() {
  _SQL = await initSqlJs();

  // Load existing DB file or create new one
  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    _db = new _SQL.Database(fileBuffer);
    console.log('✅  Loaded existing database');
  } else {
    _db = new _SQL.Database();
    console.log('✅  Created new database');
  }

  // Create schema
  _db.run(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      aliases TEXT DEFAULT '[]',
      unit TEXT DEFAULT 'piece',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL UNIQUE,
      quantity REAL DEFAULT 0,
      buy_price REAL DEFAULT 0,
      sell_price REAL DEFAULT 0,
      low_stock_threshold INTEGER DEFAULT 5,
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_name TEXT DEFAULT 'Customer',
      total REAL DEFAULT 0,
      paid REAL DEFAULT 0,
      status TEXT DEFAULT 'paid',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bill_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      product_name TEXT NOT NULL,
      quantity REAL NOT NULL,
      price REAL NOT NULL,
      total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS voice_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transcript TEXT NOT NULL,
      intent TEXT,
      language TEXT DEFAULT 'en',
      success INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);

  persist();

  // Seed if empty
  const count = _db.exec('SELECT COUNT(*) as c FROM products');
  const existing = count[0]?.values[0][0] ?? 0;

  if (existing === 0) {
    for (const p of seedProducts) {
      _db.run(
        'INSERT INTO products (name, aliases, unit) VALUES (?, ?, ?)',
        [p.name, JSON.stringify(p.aliases), p.unit]
      );
      const pidRows = _db.exec('SELECT last_insert_rowid() as id');
      const pid     = pidRows[0].values[0][0];
      const qty     = Math.floor(Math.random() * 40) + 10;
      _db.run(
        'INSERT INTO inventory (product_id, quantity, buy_price, sell_price) VALUES (?, ?, ?, ?)',
        [pid, qty, p.buy, p.sell]
      );
    }
    persist();
    console.log('✅  Seeded 10 products');
  }

  return { prepare, exec, getDb };
}

module.exports = { init, prepare: (...args) => prepare(...args), exec, getDb };
