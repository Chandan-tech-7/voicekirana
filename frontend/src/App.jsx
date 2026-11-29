import { useState, useEffect, useRef } from 'react';

const API = import.meta.env.VITE_API_URL || '/api';

// ─── Speech Recognition Hook ───────────────────────────────────────────────────
function useSpeechRecognition({ lang, onResult, onEnd }) {
  const recRef = useRef(null);
  const [supported, setSupported] = useState(true);
  const [listening, setListening]  = useState(false);

  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { setSupported(false); return; }

    const rec = new SpeechRecognition();
    rec.continuous     = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.lang = lang === 'te' ? 'te-IN' : 'en-IN';

    rec.onstart  = () => setListening(true);
    rec.onend    = () => { setListening(false); if (onEnd) onEnd(); };
    rec.onerror  = () => { setListening(false); if (onEnd) onEnd(); };
    rec.onresult = (e) => {
      let interim = '', final = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) final += t;
        else interim += t;
      }
      if (onResult) onResult(final || interim, final !== '');
    };

    recRef.current = rec;
    return () => { try { rec.stop(); } catch (_) {} };
  }, [lang]);

  const start = () => {
    if (!recRef.current) return;
    try { recRef.current.start(); } catch (_) {}
  };
  const stop = () => {
    if (!recRef.current) return;
    try { recRef.current.stop(); } catch (_) {}
  };

  return { supported, listening, start, stop };
}

// ─── TTS helper ────────────────────────────────────────────────────────────────
function speak(text, lang = 'en') {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang  = lang === 'te' ? 'te-IN' : 'en-IN';
  utter.rate  = 0.95;
  utter.pitch = 1.0;
  window.speechSynthesis.speak(utter);
}

// ─── Components ────────────────────────────────────────────────────────────────

function WaveformAnimation() {
  return (
    <div className="waveform">
      {[...Array(7)].map((_, i) => (
        <div key={i} className="wave-bar" />
      ))}
    </div>
  );
}

function StatCard({ label, value, type = 'saffron' }) {
  return (
    <div className={`stat-card ${type}`}>
      <div className="label">{label}</div>
      <div className="value">{value}</div>
    </div>
  );
}

function ResponseCard({ intent, message, success }) {
  const intentIcons = {
    ADD_STOCK:    '📦',
    SELL:         '🧾',
    CHECK_STOCK:  '🔍',
    SALES_REPORT: '📊',
    UNKNOWN:      '❓',
  };
  const icon  = intentIcons[intent] || '💬';
  const cls   = success === true ? 'success' : success === false ? 'error' : 'neutral';
  const label = {
    ADD_STOCK: 'Stock Added', SELL: 'Bill Created',
    CHECK_STOCK: 'Stock Check', SALES_REPORT: 'Sales Report', UNKNOWN: 'Command'
  }[intent] || 'Response';

  return (
    <div className={`response-card ${cls}`}>
      <div className="response-icon">{icon}</div>
      <div className="response-body">
        <div className="response-intent">{label}</div>
        <div className="response-msg">{message}</div>
      </div>
    </div>
  );
}

function BillDisplay({ data }) {
  if (!data) return null;
  const time = new Date().toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit' });
  return (
    <div className="bill-card">
      <div className="bill-header">
        <h3>🧾 Bill — {data.customerName}</h3>
        <span>{time}</span>
      </div>
      <table className="bill-items-table">
        <thead>
          <tr>
            <th>Item</th>
            <th>Qty</th>
            <th>Rate</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((item, i) => (
            <tr key={i}>
              <td>{item.name}</td>
              <td>{item.qty}</td>
              <td>₹{item.price}</td>
              <td>₹{item.total}</td>
            </tr>
          ))}
          <tr className="bill-total-row">
            <td colSpan={3}><strong>Total</strong></td>
            <td><strong>₹{data.total}</strong></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function HintGrid({ lang }) {
  const hints = lang === 'te'
    ? [
        { label: 'స్టాక్ జోడించు', en: '"Add 5 Maggi"', te: '"5 Maggi stock add cheyyi"' },
        { label: 'అమ్ముడు',        en: '"Sell 2 Parle-G to Raju"', te: '"Raju ki 2 Parle-G ivvu"' },
        { label: 'స్టాక్ తనిఖీ',   en: '"Check Maggi stock"', te: '"Maggi enni unnaayi?"' },
        { label: 'సేల్స్ రిపోర్ట్',  en: '"Today\'s sales"', te: '"Nenu eppati sales?"' },
      ]
    : [
        { label: 'Add Stock',   en: '"Add 5 Maggi packets at 15 rupees"', te: '' },
        { label: 'Create Bill', en: '"Sell 2 Parle-G to Raju"', te: '' },
        { label: 'Check Stock', en: '"How much Maggi is left?"', te: '' },
        { label: 'Sales Report',en: '"Today\'s total sales"', te: '' },
      ];

  return (
    <div className="hint-grid">
      {hints.map((h, i) => (
        <div key={i} className="hint-card">
          <div className="hint-label">{h.label}</div>
          <div className="hint-example">{h.en}</div>
          {h.te && <div className="hint-te">{h.te}</div>}
        </div>
      ))}
    </div>
  );
}

// ─── Inventory Tab ─────────────────────────────────────────────────────────────
function InventoryTab() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    fetch(`${API}/inventory`)
      .then(r => r.json())
      .then(d => { setItems(d); setLoading(false); })
      .catch(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  if (loading) return <div className="loading">Loading inventory…</div>;

  const lowCount = items.filter(i => i.low_stock).length;

  return (
    <div>
      <div className="section-title">
        📦 Inventory
        {lowCount > 0 && <span className="badge badge-red">⚠ {lowCount} low</span>}
      </div>
      {items.length === 0 ? (
        <div className="empty"><div className="emoji">📦</div><p>No inventory yet. Add stock by voice!</p></div>
      ) : (
        <table className="inv-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Stock</th>
              <th>Unit</th>
              <th>Buy ₹</th>
              <th>Sell ₹</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {items.map(item => (
              <tr key={item.id}>
                <td><strong>{item.name}</strong></td>
                <td className={item.low_stock ? 'qty-low' : 'qty-ok'}>
                  {item.quantity}
                </td>
                <td>{item.unit}</td>
                <td>₹{item.buy_price}</td>
                <td>₹{item.sell_price}</td>
                <td>
                  {item.low_stock
                    ? <span className="badge badge-red">Low</span>
                    : <span className="badge badge-green">OK</span>
                  }
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ─── Bills Tab ─────────────────────────────────────────────────────────────────
function BillsTab() {
  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`${API}/bills`)
      .then(r => r.json())
      .then(d => { setBills(d); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  if (loading) return <div className="loading">Loading bills…</div>;

  return (
    <div>
      <div className="section-title">🧾 Recent Bills</div>
      {bills.length === 0 ? (
        <div className="empty">
          <div className="emoji">🧾</div>
          <p>No bills yet. Say "Sell 2 Maggi to Raju" to create one!</p>
        </div>
      ) : (
        <div className="bills-list">
          {bills.map(bill => (
            <div key={bill.id} className="bill-row">
              <div className="bill-row-left">
                <h4>👤 {bill.customer_name}</h4>
                <p>{bill.items_summary}</p>
              </div>
              <div className="bill-row-right">
                <div className="bill-amount">₹{bill.total}</div>
                <div className="bill-time">
                  {new Date(bill.created_at).toLocaleString('en-IN', {
                    day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit'
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Voice Tab (main) ──────────────────────────────────────────────────────────
function VoiceTab({ lang, stats, onStatsRefresh }) {
  const [transcript, setTranscript]   = useState('');
  const [isFinal, setIsFinal]         = useState(false);
  const [response, setResponse]       = useState(null);
  const [billData, setBillData]       = useState(null);
  const [processing, setProcessing]   = useState(false);

  const handleResult = (text, final) => {
    setTranscript(text);
    setIsFinal(final);
  };

  const handleEnd = async () => {
    if (!isFinal || !transcript.trim()) return;
    setProcessing(true);
    setBillData(null);

    try {
      const res = await fetch(`${API}/command`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript, language: lang }),
      });
      const data = await res.json();

      setResponse({ intent: data.intent, message: data.message, success: data.success });

      // Speak response
      const msgToSpeak = lang === 'te' && data.messageTE ? data.messageTE : data.message;
      speak(msgToSpeak, lang);

      // Show bill if SELL
      if (data.intent === 'SELL' && data.data) {
        setBillData(data.data);
      }

      // Refresh stats
      onStatsRefresh();
    } catch {
      setResponse({
        intent: 'UNKNOWN',
        message: 'Could not reach the server. Is the backend running?',
        success: false
      });
    } finally {
      setProcessing(false);
    }
  };

  const { supported, listening, start, stop } = useSpeechRecognition({
    lang,
    onResult: handleResult,
    onEnd:    handleEnd,
  });

  const handleMic = () => {
    if (listening) {
      stop();
    } else {
      setTranscript('');
      setIsFinal(false);
      setResponse(null);
      setBillData(null);
      start();
    }
  };

  return (
    <div className="voice-panel">
      {/* Stats */}
      <div className="stats-row" style={{ width: '100%' }}>
        <StatCard label="Today's Revenue" value={`₹${stats.today?.revenue?.toFixed(0) ?? 0}`} type="saffron" />
        <StatCard label="Bills Today"     value={stats.today?.bills ?? 0}       type="green"  />
        <StatCard label="Low Stock Items" value={stats.lowStockCount ?? 0}       type="red"    />
      </div>

      {/* Mic button */}
      <div className={`mic-wrap ${listening ? 'listening' : ''}`}>
        <div className="mic-ring" />
        <div className="mic-ring" />
        <button
          className={`mic-btn ${listening ? 'listening' : ''}`}
          onClick={handleMic}
          disabled={!supported || processing}
          title={supported ? (listening ? 'Tap to stop' : 'Tap to speak') : 'Speech not supported in this browser'}
        >
          {processing ? '⏳' : listening ? '🛑' : '🎤'}
        </button>
      </div>

      {!supported && (
        <div className="response-card error" style={{ width: '100%' }}>
          <div className="response-icon">⚠️</div>
          <div className="response-body">
            <div className="response-intent">Browser Not Supported</div>
            <div className="response-msg">
              Speech recognition requires Chrome or Edge. Please open the app in Chrome.
            </div>
          </div>
        </div>
      )}

      <div className="mic-label">
        {listening ? <><strong>Listening…</strong> speak now</> : 'Tap to speak'}
      </div>

      {listening && <WaveformAnimation />}

      {/* Transcript */}
      {(transcript || listening) && (
        <div className="transcript-box" style={{ width: '100%' }}>
          <div className="transcript-label">You said</div>
          <div className={`transcript-text ${!transcript ? 'placeholder' : ''}`}>
            {transcript || 'Waiting for speech…'}
          </div>
        </div>
      )}

      {/* Response */}
      {response && (
        <ResponseCard
          intent={response.intent}
          message={response.message}
          success={response.success}
        />
      )}

      {/* Bill display */}
      {billData && <BillDisplay data={billData} />}

      {/* Hint grid */}
      {!listening && !response && <HintGrid lang={lang} />}
    </div>
  );
}

// ─── App ───────────────────────────────────────────────────────────────────────
export default function App() {
  const [tab,  setTab]  = useState('voice');
  const [lang, setLang] = useState('en');
  const [stats, setStats] = useState({});

  const fetchStats = () => {
    fetch(`${API}/stats`).then(r => r.json()).then(setStats).catch(() => {});
  };

  useEffect(() => { fetchStats(); }, []);

  return (
    <div className="app">
      {/* Header */}
      <header className="header">
        <div className="header-brand">
          <span className="header-logo">🛒</span>
          <div>
            <div className="header-title">VoiceKirana</div>
            <div className="header-subtitle">మీ దుకాణం, మీ గొంతు — Your shop, your voice</div>
          </div>
        </div>
        <div className="lang-toggle">
          <button className={`lang-btn ${lang === 'en' ? 'active' : ''}`} onClick={() => setLang('en')}>EN</button>
          <button className={`lang-btn ${lang === 'te' ? 'active' : ''}`} onClick={() => setLang('te')}>తె</button>
        </div>
      </header>

      {/* Nav */}
      <nav className="nav">
        <button className={`nav-btn ${tab === 'voice' ? 'active' : ''}`}     onClick={() => setTab('voice')}>🎤 Voice</button>
        <button className={`nav-btn ${tab === 'inventory' ? 'active' : ''}`} onClick={() => setTab('inventory')}>📦 Inventory</button>
        <button className={`nav-btn ${tab === 'bills' ? 'active' : ''}`}     onClick={() => setTab('bills')}>🧾 Bills</button>
      </nav>

      {/* Main content */}
      <main className="main">
        {tab === 'voice'     && <VoiceTab lang={lang} stats={stats} onStatsRefresh={fetchStats} />}
        {tab === 'inventory' && <InventoryTab />}
        {tab === 'bills'     && <BillsTab />}
      </main>
    </div>
  );
}
