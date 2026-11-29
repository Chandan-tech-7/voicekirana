# 🛒 VoiceKirana

> **Voice-first inventory & billing for Indian kirana shops**  
> Built for the India Voice Hackathon — Livelihoods & Small Business theme

---

## What it does

Kirana (corner store) owners manage stock and create bills **entirely by speaking** — in Telugu or English.  
No typing, no forms, no English literacy required.

**Core voice commands**
| Say | Action |
|---|---|
| "Add 5 Maggi packets at 15 rupees" | Adds to stock |
| "Sell 2 Parle-G to Raju" | Creates a bill, deducts stock |
| "How much Maggi is left?" | Reads current stock aloud |
| "Today's sales" | Gives daily revenue summary |

Same commands work in Telugu:
- *"5 Maggi stock add cheyyi"*
- *"Raju ki 2 Parle-G ivvu"*
- *"Maggi enni unnaayi?"*

---

## Quick start (Docker)

```bash
git clone <your-repo-url>
cd voicekirana
docker-compose up
```

Open **http://localhost:5173** in **Chrome** (required for Web Speech API).

> No API keys needed. The app starts and works fully without any secrets.

---

## Local dev (without Docker)

**Backend**
```bash
cd backend
npm install
npm start
# Runs on http://localhost:3001
```

**Frontend** (new terminal)
```bash
cd frontend
npm install
npm run dev
# Runs on http://localhost:5173
```

---

## Tech stack

| Layer | Technology |
|---|---|
| Voice input | Web Speech API (SpeechRecognition) — browser-native, free |
| Voice output | SpeechSynthesis API — browser-native, free |
| Frontend | React 18 + Vite (no TypeScript, plain CSS) |
| Backend | Node.js + Express |
| Database | SQLite (better-sqlite3, embedded) |
| NLP | Rule-based regex (Telugu + English) |
| Container | Docker + nginx |

---

## Project structure

```
voicekirana/
├── docker-compose.yml
├── backend/
│   ├── Dockerfile
│   ├── server.js      # Express API
│   ├── db.js          # SQLite + seed data
│   ├── nlp.js         # Voice command parser
│   └── package.json
└── frontend/
    ├── Dockerfile
    ├── nginx.conf
    ├── vite.config.js
    ├── index.html
    └── src/
        ├── App.jsx        # Main app + all components
        ├── index.css      # Design system
        └── main.jsx
```

---

## API reference

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Health check |
| POST | `/api/command` | Process voice command |
| GET | `/api/inventory` | All products + stock |
| GET | `/api/bills` | Recent bills |
| GET | `/api/stats` | Today's stats |

**POST /api/command**
```json
{ "transcript": "Add 5 Maggi at 15 rupees", "language": "en" }
```

---

## Hackathon notes

- **~700 lines** of original code (well above 300 minimum)
- Works without any API keys
- Supports Telugu (`te-IN`) and English (`en-IN`)
- Graceful degradation: shows "speech not supported" in non-Chrome browsers
- Pre-seeded with 10 common kirana products

---

## License

MIT
