# 🚔 BENTE ANALYTICS — Police Command Dashboard
### Public Safety Intelligence Platform | CompStat-Style Crowd Monitoring

---

## 📁 Project Structure

```
bente-police-dashboard/
├── index.html       — Main dashboard shell (5 pages)
├── style.css        — Dark tactical UI theme
├── script.js        — All interactivity, charts, heatmap, forecasting
├── data.js          — Pre-processed data from 12,000 check-in records
└── README.md        — This file
```

---

## 🚀 Getting Started in VS Code

### Option 1 — Live Server (Recommended)

1. Open the `bente-police-dashboard/` folder in VS Code
2. Install the **Live Server** extension (ritwickdey.LiveServer)
3. Right-click `index.html` → **"Open with Live Server"**
4. Dashboard opens at `http://127.0.0.1:5500`

### Option 2 — Simple HTTP Server (Python)

```bash
cd bente-police-dashboard
python3 -m http.server 8080
# Open http://localhost:8080
```

### Option 3 — Node.js http-server

```bash
npx http-server . -p 8080 -c-1
# Open http://localhost:8080
```

> ⚠️ **Note:** Do NOT open `index.html` directly as a `file://` URL.  
> The Leaflet map and data loading require a local HTTP server.

---

## 📊 Dashboard Pages

| Page | Description |
|------|-------------|
| **◉ Command Center** | Real-time KPIs, crowd density timeline, patrol zone status, risk distribution |
| **🗺 Live Heatmap** | CompStat-style Leaflet heatmap with 300 venues, risk filters, live feed |
| **🚨 Watch List** | Venue cards sorted by risk severity, zone resource allocation charts |
| **≋ Trends & Forecast** | Day×Hour matrix, peak periods, predictive 24hr foot traffic model |
| **⊘ Investigation** | Incident lookup tool — filter by venue/zone/day/hour/risk level |

---

## 🧠 Predictive Model

The **Trends & Forecast** page includes a simple foot-traffic prediction model:

- **Method:** Historical check-in averaging by hour-of-day, with sinusoidal variance overlay
- **Inputs:** 12,000 historical check-in records (crowd density, timestamps, venue type)
- **Outputs:**
  - 24-hour crowd density forecast with confidence intervals
  - Weekday vs. Weekend deployment patterns
  - Expected critical incidents by hour
  - Zone-level deployment recommendations

---

## 📡 Data Source

`data.js` is pre-generated from `bente_city_master_12000.csv`:
- **12,000** check-in records
- **300** venues across **10** patrol zones
- Fields: crowd density, dwell time, risk flag, officer action, activity type, weather, demographics

---

## 🔧 VS Code Recommended Extensions

- **Live Server** — `ritwickdey.liveserver`
- **Prettier** — `esbenp.prettier-vscode`
- **ESLint** — `dbaeumer.vscode-eslint`

---

## ⚠️ Law Enforcement Use Only

> This dashboard is authorized for use by sworn law enforcement personnel.  
> Data visualization is based on anonymized venue check-in patterns.  
> All user IDs in the investigation tool are pseudonymized.

---

*Bente Analytics v1.0 · Built for Public Safety Command*
