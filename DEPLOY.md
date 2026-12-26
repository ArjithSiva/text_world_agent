# Deploying Text World Agent

## 1. Render (Recommended — Single Service)
This repo includes a ready-to-use [`render.yaml`](render.yaml) Blueprint:
- **Runtime:** Python (`uvicorn server:app --host 0.0.0.0 --port $PORT`)
- **Build:** Installs `requirements.txt` + `requirements-web.txt`, then builds `web/dist` with `npm ci && npm run build`.
- **Health check:** `/api/health`
- **Security defaults (`APP_MODE=hosted`):**
  - Server-side local port probing (`11434`, `9931`, `8080`, `1234`, `1337`, `8000`) is disabled.
  - Custom `base_url` requests must use `https://` and resolve to public IPs (SSRF protection).
  - Visitor Cloud API keys live only in browser `sessionStorage` and are passed per request (never stored in global server state or written to disk).
  - Visitor game boards are isolated by `X-Session-Id` with a 45-minute idle TTL and 200-session cap.

### Free Tier vs. Always-On
- **Free Web Service:** Sleeps after ~15 min idle; first visit takes ~30–60s to wake. In-memory scores/sessions reset on sleep/restart.
- **Starter / Always-On:** Zero cold start; ideal for demos and hackathons.

### Optional Hosted Demo Key
Set `HOSTED_DEMO_API_KEY` in the Render dashboard (`sync: false`). Visitors get a rate-limited **Hosted Demo** option (`HOSTED_DEMO_RATE_PER_MIN`, `HOSTED_DEMO_TURN_CAP`) without entering a key.

## 2. Vercel (Optional Split Hosting)
- Deploy `web/` on Vercel (`Build: npm run build`, `Output: dist`).
- Host `server.py` on Render (same `render.yaml`) and proxy `/api/*` via `vercel.json` rewrites to your Render URL.

## 3. Connecting Your Local PC from a Hosted Site
In the Model Modal, pick **Connect My Local PC (Browser-Direct)**. Your browser calls `http://127.0.0.1:<port>` directly and sends only the chosen action back to the server:
- **Windows PowerShell (Ollama):**
  ```powershell
  Stop-Process -Name "ollama","ollama app" -Force -ErrorAction SilentlyContinue; $env:OLLAMA_ORIGINS="https://text-world-agent.onrender.com"; ollama serve
  ```
- **Common Ollama fixes:**
  - **Getting `HTTP 403`?** Fully quit the Ollama tray icon (both `ollama` and `ollama app`) before restarting so it reads `OLLAMA_ORIGINS`.
  - **Getting `Failed to fetch`?** Keep the `ollama serve` terminal open while playing — or save `OLLAMA_ORIGINS` as a Windows User environment variable and relaunch Ollama from the Start menu.
  - **Taking a few seconds to start?** Wait ~5–10s for GPU discovery (`Listening on 127.0.0.1:11434`); `ollama.com` timeout warnings in the log are harmless for local models.
- **Chrome:** Click **Allow** when prompted for Local Network Access.
- **LM Studio:** Start the server with `--cors` or toggle **Enable CORS** in Server Settings.
