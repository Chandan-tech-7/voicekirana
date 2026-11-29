const express = require('express');
const cors    = require('cors');
const dbModule = require('./db');
const { parseCommand, buildResponse } = require('./nlp');

const app  = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', app: 'VoiceKirana', version: '1.0.0' });
});

// ── Voice command endpoint ────────────────────────────────────────────────────
app.post('/api/command', (req, res) => {
  try {
    const { transcript, language = 'en' } = req.body;
    if (!transcript || !transcript.trim()) {
      return res.status(400).json({ error: 'transcript is required' });
    }

    const { prepare } = dbModule;
    const parsed   = parseCommand(transcript, language, prepare);
    const response = buildResponse(parsed, prepare);

    prepare('INSERT INTO voice_logs (transcript, intent, language, success) VALUES (?, ?, ?, ?)')
      .run(transcript, parsed.intent, language, response.success ? 1 : 0);

    res.json({ intent: parsed.intent, ...response });
  } catch (err) {
    console.error('Command error:', err);
    res.status(500).json({ error: 'Internal error', details: err.message });
  }
});

// ── Inventory ─────────────────────────────────────────────────────────────────
app.get('/api/inventory', (req, res) => {
  try {
    const rows = dbModule.prepare(`
      SELECT p.id, p.name, p.unit, i.quantity, i.buy_price, i.sell_price,
             i.low_stock_threshold, i.updated_at,
             CASE WHEN i.quantity <= i.low_stock_threshold THEN 1 ELSE 0 END as low_stock
      FROM inventory i
      JOIN products p ON p.id = i.product_id
      ORDER BY p.name ASC
    `).all();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/inventory/:productId', (req, res) => {
  try {
    const { productId } = req.params;
    const { quantity, sell_price, buy_price } = req.body;
    // sql.js doesn't support COALESCE with bound params the same way, fetch first
    const existing = dbModule.prepare('SELECT * FROM inventory WHERE product_id = ?').get(productId);
    if (!existing) return res.status(404).json({ error: 'Not found' });
    dbModule.prepare(`
      UPDATE inventory SET
        quantity   = ?,
        sell_price = ?,
        buy_price  = ?,
        updated_at = datetime('now')
      WHERE product_id = ?
    `).run(
      quantity   ?? existing.quantity,
      sell_price ?? existing.sell_price,
      buy_price  ?? existing.buy_price,
      productId
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Bills ─────────────────────────────────────────────────────────────────────
app.get('/api/bills', (req, res) => {
  try {
    const bills = dbModule.prepare(`
      SELECT b.id, b.customer_name, b.total, b.paid, b.status, b.created_at,
             group_concat(bi.product_name || ' x' || bi.quantity, ', ') as items_summary
      FROM bills b
      LEFT JOIN bill_items bi ON bi.bill_id = b.id
      GROUP BY b.id
      ORDER BY b.created_at DESC
      LIMIT 50
    `).all();
    res.json(bills);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/bills/:id', (req, res) => {
  try {
    const bill  = dbModule.prepare('SELECT * FROM bills WHERE id = ?').get(req.params.id);
    const items = dbModule.prepare('SELECT * FROM bill_items WHERE bill_id = ?').all(req.params.id);
    if (!bill) return res.status(404).json({ error: 'Bill not found' });
    res.json({ ...bill, items });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Stats ─────────────────────────────────────────────────────────────────────
app.get('/api/stats', (req, res) => {
  try {
    const today = dbModule.prepare(`
      SELECT COUNT(*) as bills, COALESCE(SUM(total),0) as revenue
      FROM bills WHERE date(created_at) = date('now')
    `).get();

    const lowStock = dbModule.prepare(`
      SELECT COUNT(*) as count FROM inventory WHERE quantity <= low_stock_threshold
    `).get();

    const totalProducts = dbModule.prepare('SELECT COUNT(*) as count FROM products').get();

    const topSelling = dbModule.prepare(`
      SELECT bi.product_name, SUM(bi.quantity) as sold
      FROM bill_items bi
      JOIN bills b ON b.id = bi.bill_id
      WHERE date(b.created_at) = date('now')
      GROUP BY bi.product_name
      ORDER BY sold DESC
      LIMIT 3
    `).all();

    res.json({
      today:         { bills: today?.bills || 0, revenue: today?.revenue || 0 },
      lowStockCount: lowStock?.count || 0,
      totalProducts: totalProducts?.count || 0,
      topSelling
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Products ──────────────────────────────────────────────────────────────────
app.get('/api/products', (req, res) => {
  try {
    res.json(dbModule.prepare('SELECT * FROM products ORDER BY name').all());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/products', (req, res) => {
  try {
    const { name, unit = 'piece', sell_price = 0, buy_price = 0 } = req.body;
    if (!name) return res.status(400).json({ error: 'name required' });
    const p = dbModule.prepare('INSERT INTO products (name, aliases, unit) VALUES (?, ?, ?)').run(name, '[]', unit);
    dbModule.prepare('INSERT INTO inventory (product_id, quantity, buy_price, sell_price) VALUES (?, 0, ?, ?)')
      .run(p.lastInsertRowid, buy_price, sell_price);
    res.json({ id: p.lastInsertRowid, name, unit });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Voice logs ────────────────────────────────────────────────────────────────
app.get('/api/logs', (req, res) => {
  try {
    res.json(dbModule.prepare('SELECT * FROM voice_logs ORDER BY created_at DESC LIMIT 100').all());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Boot ─────────────────────────────────────────────────────────────────────
dbModule.init().then(() => {
  app.listen(PORT, () => {
    console.log(`\n🛒  VoiceKirana backend running on http://localhost:${PORT}`);
    console.log(`    GET  /api/health`);
    console.log(`    POST /api/command  { transcript, language }`);
    console.log(`    GET  /api/inventory`);
    console.log(`    GET  /api/bills\n`);
  });
}).catch(err => {
  console.error('Failed to initialise database:', err);
  process.exit(1);
});
