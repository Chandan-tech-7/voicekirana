/**
 * nlp.js — Voice command parser for VoiceKirana
 *
 * Supports Telugu and English commands (pure regex, no API key needed).
 * prepare() is passed in from server.js to avoid circular deps.
 *
 * Intents:
 *   ADD_STOCK    — "2 Maggi packets vachaayi, 15 rupees each"
 *   SELL         — "Raju ki 3 Maggi ivvu"
 *   CHECK_STOCK  — "Maggi enni unnaayi?"
 *   SALES_REPORT — "Nenu eppati sales cheppagalava?"
 *   UNKNOWN      — fallback
 */

function normalise(text) {
  return text
    .toLowerCase()
    .replace(/[,।|\.!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractNumber(text) {
  const digits = text.match(/\d+(\.\d+)?/);
  if (digits) return parseFloat(digits[0]);

  const EN = { one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,
                eleven:11,twelve:12,fifteen:15,twenty:20,thirty:30,fifty:50,hundred:100 };
  for (const [w, v] of Object.entries(EN)) {
    if (new RegExp(`\\b${w}\\b`).test(text)) return v;
  }

  const TE = { 'ఒక్కటి':1,'రెండు':2,'మూడు':3,'నాలుగు':4,'ఐదు':5,
               'ఆరు':6,'ఏడు':7,'ఎనిమిది':8,'తొమ్మిది':9,'పది':10,
               'పన్నెండు':12,'పదిహేను':15,'ఇరవై':20,'యాభై':50 };
  for (const [w, v] of Object.entries(TE)) {
    if (text.includes(w)) return v;
  }

  return null;
}

function buildProductLookup(prepare) {
  const rows = prepare(`
    SELECT p.id, p.name, p.aliases, p.unit, i.sell_price
    FROM products p
    JOIN inventory i ON i.product_id = p.id
  `).all();

  const lookup = {};
  for (const row of rows) {
    let aliases = [];
    try { aliases = JSON.parse(row.aliases || '[]'); } catch (_) {}
    const entry = { id: row.id, name: row.name, unit: row.unit, sellPrice: row.sell_price };
    lookup[row.name.toLowerCase()] = entry;
    for (const alias of aliases) {
      if (alias) lookup[alias.toLowerCase()] = entry;
    }
  }
  return lookup;
}

function findProduct(text, lookup) {
  const keys = Object.keys(lookup).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    if (text.includes(key)) return lookup[key];
  }
  return null;
}

const ADD_PATTERNS = [
  /\b(vachaayi|vachayi|vachindi|stock|teesukochhaanu|teesukochanu|annaanu|load|వచ్చాయి|తెచ్చాను|కొన్నాను)\b/i,
  /\b(add|added|received|bought|purchase|arrived|aaya|aaye|laaya|laaye|mila|mile)\b/i
];

const SELL_PATTERNS = [
  /\b(ivvu|iyyi|ivvandi|ivadam|అమ్మాను|అమ్మండి|bill|బిల్|కస్టమర్)\b/i,
  /\b(sell|sold|give|bill|customer|de do|dedo|becho|dena)\b/i
];

const STOCK_CHECK_PATTERNS = [
  /\b(enni|enta|stock chekku|how much|how many|kitna|kya bacha|ఎంత|ఎన్ని|స్టాక్)\b/i
];

const REPORT_PATTERNS = [
  /\b(sales|report|aaj|today|ippudu|total|నేడు|మొత్తం|అమ్మకాలు)\b/i
];

function parseCommand(transcript, language = 'en', prepare) {
  const text   = normalise(transcript);
  const lookup = buildProductLookup(prepare);

  if (ADD_PATTERNS.some(p => p.test(text))) {
    const product = findProduct(text, lookup);
    const qty     = extractNumber(text) || 1;

    const priceMatch = text.match(/(?:rupees?|rupai|rs\.?|₹|ki|కి|రూపాయలు)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:rupees?|rupai|rs\.?|₹|కి|రూపాయలు)/i);
    const buyPrice = priceMatch ? parseFloat(priceMatch[1] || priceMatch[2]) : null;

    return { intent: 'ADD_STOCK', product: product || null, qty, buyPrice, raw: transcript };
  }

  if (SELL_PATTERNS.some(p => p.test(text))) {
    const product  = findProduct(text, lookup);
    const qty      = extractNumber(text) || 1;

    const custMatch  = text.match(/([a-z\u0C00-\u0C7F]+)\s+(?:ki|ko|ku|కి|గారికి)\s/i);
    const customerName = custMatch ? capitalise(custMatch[1]) : 'Customer';

    return { intent: 'SELL', product: product || null, qty, customerName, raw: transcript };
  }

  if (STOCK_CHECK_PATTERNS.some(p => p.test(text))) {
    const product = findProduct(text, lookup);
    return { intent: 'CHECK_STOCK', product: product || null, raw: transcript };
  }

  if (REPORT_PATTERNS.some(p => p.test(text))) {
    return { intent: 'SALES_REPORT', raw: transcript };
  }

  return { intent: 'UNKNOWN', raw: transcript };
}

function capitalise(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function buildResponse(parsed, prepare) {
  const { intent, product, qty, buyPrice, customerName } = parsed;

  if (intent === 'ADD_STOCK') {
    if (!product) {
      return {
        message:   "Sorry, I couldn't recognise the product. Try: 'Add 5 Maggi at 15 rupees'.",
        messageTE: "క్షమించండి, ఏ వస్తువో అర్థం కాలేదు. మళ్ళీ చెప్పండి.",
        success: false
      };
    }

    const row       = prepare('SELECT * FROM inventory WHERE product_id = ?').get(product.id);
    const newQty    = (row ? row.quantity : 0) + qty;
    const newBuy    = buyPrice || (row ? row.buy_price : 0);
    const newSell   = newBuy ? Math.ceil(newBuy * 1.15) : (row ? row.sell_price : 0);

    prepare(`UPDATE inventory SET quantity = ?, buy_price = ?, sell_price = ?, updated_at = datetime('now') WHERE product_id = ?`)
      .run(newQty, newBuy, newSell, product.id);

    const priceNote   = buyPrice ? ` at ₹${buyPrice} (selling ₹${newSell})` : '';
    const priceNoteTE = buyPrice ? ` ₹${buyPrice} కి` : '';

    return {
      message:   `Got it! Added ${qty} ${product.unit}(s) of ${product.name}${priceNote}. Total stock: ${newQty}.`,
      messageTE: `సరే! ${product.name} ${qty} జమ అయింది${priceNoteTE}. మొత్తం స్టాక్: ${newQty}.`,
      success: true,
      data: { productId: product.id, productName: product.name, qty: newQty }
    };
  }

  if (intent === 'SELL') {
    if (!product) {
      return {
        message:   "Couldn't find that product. Say: 'Sell 2 Maggi to Raju'.",
        messageTE: "ఏ వస్తువు అమ్మాలో అర్థం కాలేదు. మళ్ళీ చెప్పండి.",
        success: false
      };
    }

    const row = prepare('SELECT * FROM inventory WHERE product_id = ?').get(product.id);
    if (!row || row.quantity < qty) {
      return {
        message:   `Not enough stock! Only ${row ? row.quantity : 0} ${product.unit}(s) of ${product.name} available.`,
        messageTE: `స్టాక్ తక్కువగా ఉంది! ${product.name} కేవలం ${row ? row.quantity : 0} మాత్రమే ఉంది.`,
        success: false
      };
    }

    const total  = qty * row.sell_price;
    const newQty = row.quantity - qty;

    prepare(`UPDATE inventory SET quantity = ?, updated_at = datetime('now') WHERE product_id = ?`).run(newQty, product.id);

    const bill = prepare('INSERT INTO bills (customer_name, total, paid, status) VALUES (?, ?, ?, ?)').run(customerName, total, total, 'paid');
    prepare('INSERT INTO bill_items (bill_id, product_id, product_name, quantity, price, total) VALUES (?, ?, ?, ?, ?, ?)')
      .run(bill.lastInsertRowid, product.id, product.name, qty, row.sell_price, total);

    return {
      message:   `Bill ready for ${customerName}: ${qty} × ${product.name} @ ₹${row.sell_price} = ₹${total}. Remaining: ${newQty}.`,
      messageTE: `${customerName} కి బిల్ తయారైంది: ${qty} × ${product.name} = ₹${total}. మిగతా స్టాక్: ${newQty}.`,
      success: true,
      data: {
        billId: bill.lastInsertRowid,
        customerName,
        items: [{ name: product.name, qty, price: row.sell_price, total }],
        total,
        remainingStock: newQty
      }
    };
  }

  if (intent === 'CHECK_STOCK') {
    if (!product) {
      const low = prepare(`
        SELECT p.name, i.quantity, p.unit
        FROM inventory i JOIN products p ON p.id = i.product_id
        WHERE i.quantity <= i.low_stock_threshold
        ORDER BY i.quantity ASC
      `).all();

      if (!low.length) {
        return { message: 'All items are well stocked!', messageTE: 'అన్ని వస్తువులూ బాగా ఉన్నాయి!', success: true, data: { lowStock: [] } };
      }
      const list = low.map(r => `${r.name}: ${r.quantity}`).join(', ');
      return { message: `Low stock: ${list}`, messageTE: `స్టాక్ తక్కువ: ${list}`, success: true, data: { lowStock: low } };
    }

    const row = prepare('SELECT i.quantity, p.unit FROM inventory i JOIN products p ON p.id = i.product_id WHERE i.product_id = ?').get(product.id);
    const q   = row ? row.quantity : 0;
    const u   = row ? row.unit : 'units';
    return {
      message:   `${product.name}: ${q} ${u}(s) in stock.`,
      messageTE: `${product.name}: ${q} ${u} స్టాక్‌లో ఉన్నాయి.`,
      success: true,
      data: { productName: product.name, quantity: q, unit: u }
    };
  }

  if (intent === 'SALES_REPORT') {
    const today = prepare(`
      SELECT COUNT(*) as bills, COALESCE(SUM(total),0) as revenue
      FROM bills WHERE date(created_at) = date('now')
    `).get();

    const rev   = today?.revenue || 0;
    const bills = today?.bills   || 0;
    return {
      message:   `Today: ${bills} bills, revenue ₹${Number(rev).toFixed(2)}.`,
      messageTE: `ఈ రోజు: ${bills} బిల్లులు, ₹${Number(rev).toFixed(2)} సంపాదన.`,
      success: true,
      data: { bills, revenue: rev }
    };
  }

  return {
    message:   "I didn't understand. Try: 'Add 5 Maggi' or 'Sell 2 Parle-G to Raju'.",
    messageTE: "అర్థం కాలేదు. మళ్ళీ చెప్పండి.",
    success: false
  };
}

module.exports = { parseCommand, buildResponse };
