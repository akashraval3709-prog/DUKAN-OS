# DukaanOS — Smart Kirana & Grocery Management Platform

Bilingual (Gujarati + English) Grocery Store Management Demo built with **React + Vite + Tailwind CSS** (Cloudflare Pages) and **Python FastAPI + SQLAlchemy** (Render + TiDB / SQLite).

## Local Development

### 1. Backend (`d:\DUKANOS\backend`)
- Runs on **local SQLite (`dukanos_demo.db`)** automatically if `DATABASE_URL` is not set.
- To connect **TiDB Cloud**, copy `.env.example` to `.env` and set `DATABASE_URL=mysql+pymysql://...`.

```powershell
cd d:\DUKANOS\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (`d:\DUKANOS\frontend`)
```powershell
cd d:\DUKANOS\frontend
npm install
npm run dev
```

### 3. Android Mobile App (`d:\DUKANOS\frontend\android`)
Built with Capacitor wrapping the exact DukaanOS UI and synced to the same Render + TiDB API (`https://dukaanos-api.onrender.com`).

```powershell
cd d:\DUKANOS\frontend
$env:VITE_API_URL="https://dukaanos-api.onrender.com"
npm run build
npx cap sync android
cd android
$env:JAVA_HOME="C:\Program Files\Android\Android Studio\jbr"
.\gradlew.bat assembleDebug
```
Output APK: `d:\DUKANOS\DukaanOS-App.apk` (and `frontend/android/app/build/outputs/apk/debug/app-debug.apk`).

## Production Deployment (Render + TiDB + Cloudflare Pages)

1. **TiDB Cloud:** Create a Serverless cluster and database `dukanos`, copy the SQLAlchemy MySQL URL (`mysql+pymysql://...`).
2. **Render (Backend):** Deploy `backend/` using `render.yaml` (`uvicorn app.main:app --host 0.0.0.0 --port $PORT`) and set `DATABASE_URL` + `ALLOWED_ORIGINS`.
3. **Cloudflare Pages (Frontend):**
   - Root directory: `frontend`
   - Build command: `npm run build`
   - Output directory: `dist`
   - Environment variable: `VITE_API_URL=https://<your-render-service>.onrender.com`
