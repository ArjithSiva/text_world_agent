# Text World Agent

An agent that explores a text-adventure world, maintains a structured, persistent World Model rather than a growing chat history, and pairs a local small language model (via Ollama) as a stateless decision step (`next_action = f(objective, current_world_slice)`) with a pluggable game shelf, FastAPI web bridge, and **Cozy Tabletop Dungeon** React frontend.

```text
[WORLD INPUT]  --game.py-->  raw text
      |
      v
[EXTRACTOR]  (extractor.py) --> structured observation
      |
      v
[WORLD MODEL] (world_model.py, updater.py) --> persistent structured store
      |
      v
[QUERY]      (query.py) --> small "world slice" (NOT the whole model)
      |
      v
[SLM AGENT]  (agent.py) --> { objective + world slice } --> one action
      |
      v
   back to game.py, repeat (main.py)
```

The agent is never shown conversation history. Every turn's prompt is constructed fresh from what the world model currently believes—see `query.py`.

---

## 1. Architecture & What's in the Box

### Core CLI Engine (Untouched)
Dependencies for the core CLI live in `requirements.txt`.

| File | Role |
| :--- | :--- |
| `game.py` | The text-adventure environment (ground truth, hidden from the agent) |
| `extractor.py` | Parses the game's raw text into a structured observation |
| `world_model.py` | Persistent structured store: rooms, exits, doors, inventory; merges observations and detects/logs contradictions (state reconciliation) |
| `updater.py` | Applies each turn's observation to the world model; backfills the room graph; directly corrects the "door locked" belief the instant an unlock is confirmed |
| `query.py` | Builds the compact "world slice" handed to the agent each turn (stays small regardless of how much of the map has been explored) |
| `agent.py` | Calls the local Ollama model; a pure function of `(objective, world_slice) -> action` |
| `mock_agent.py` | A scripted, non-LLM stand-in agent for testing the pipeline without Ollama running |
| `main.py` | The agent loop that wires everything together |
| `config.py` | Model name, step limit, and objective configuration |
| `sample_logs/` | A pre-recorded successful run (via `--mock`) showing expected output structure |

### Pluggable Game Shelf (`games/`)
- **`classic_dungeon`** — Wraps the untouched original 4-room CLI pipeline (`games/classic_dungeon.py`), including Replay Mode from `sample_logs/`.
- **`twin_explorers`** — 6-room true co-op dungeon pairing a Human Scout with an AI Locksmith.
- **`parchment_spymaster`** — 4×4 co-op word deduction with Role Swap and spoiler redaction.
- **`mimic_relic_grid`** — 5×5 vs.-AI / co-op grid featuring proximity clues, 3 hearts, and a live AI belief grid.

### Web Bridge (`server.py`) & Frontend (`web/`)
- **Web Bridge (`server.py`):** FastAPI + `httpx` + `uvicorn` (`requirements-web.txt`). Exposes routes under `/api/games/*` with per-session isolation via `X-Session-Id` (45-minute idle TTL, 200-session cap) and bounded rate-limit buckets.
- **Frontend (`web/`):** React 19, TypeScript, Vite, Tailwind CSS v4, `motion`, `@formkit/auto-animate`, `@base-ui/react`, and `lucide-react`.

---

## 2. The Classic Dungeon World

```text
Storage Room --east--- Hallway ---east(locked)--> Treasure Room
                          |
                        south
                          |
                       Entrance
```

**Objective:** Find the key, unlock the treasure room, and take the treasure. The agent starts knowing nothing except that it is in the `Entrance`—it explores, and the world model fills in as it goes.

---

## 3. Local CLI Setup & Running

### 3.1 Install Python Dependencies
```bash
cd text_world_agent
pip install -r requirements.txt
```

### 3.2 Run Ollama with Your Model
Ensure the Ollama service/app is running and confirm `gemma4:e4b` is available:
```bash
ollama list
```
If `gemma4:e4b` is not listed, pull it:
```bash
ollama pull gemma4:e4b
```
`config.py` defaults to `gemma4:e4b`—update `OLLAMA_MODEL` there if you switch models.

> **CPU-only inference note:** If your track or submission rules restrict execution to local CPU inference without GPU or cloud APIs, start Ollama with GPU disabled first (for example, `set CUDA_VISIBLE_DEVICES=` on Windows or `CUDA_VISIBLE_DEVICES= ollama serve` on WSL/Linux; verify flags against `ollama --help` or the Ollama docs for your installed version).

### 3.3 Run the CLI
1. **Sanity-check without an LLM** (deterministic, solves the map in 7 steps):
   ```bash
   python main.py --mock
   ```
2. **Run with your local model:**
   ```bash
   python main.py
   ```
3. **Optional flags:**
   ```bash
   python main.py --model gemma4:e4b --max-steps 15
   ```

Each run prints steps live and writes:
- `logs/world_model_final.json` — final structured world model (rooms, exits, doors, inventory, and corrections audit log)
- `logs/transcript.jsonl` — one JSON line per step containing the world slice passed to the agent, raw model output, chosen action, and game response

---

## 4. Hosting Modes

| Mode | Local Port Probing | Custom `base_url` Rules | Cloud API Keys | Typical Use |
| :--- | :--- | :--- | :--- | :--- |
| **`APP_MODE=local`** *(default)* | Probes `11434`, `9931`, `8080`, `1234`, `1337`, `8000` | Standard local/custom access | Local/session use | Local development |
| **`APP_MODE=hosted`** | Disabled server-side | Must use `https://` and resolve to public IPs (SSRF protection) | Kept in browser `sessionStorage` only; passed per request, never stored or logged on server | Public cloud hosting |

---

## 5. Deploying Text World Agent

### 5.1 Render (Recommended — Single Service)
This repository includes a [`render.yaml`](render.yaml) Blueprint configured for `plan: free` and `APP_MODE=hosted`:
- **Runtime:** Python (`uvicorn server:app --host 0.0.0.0 --port $PORT`)
- **Build:** Installs `requirements.txt` + `requirements-web.txt`, then builds `web/dist` with `npm ci && npm run build`.
- **Health check:** `/api/health`
- **Security defaults (`APP_MODE=hosted`):**
  - Server-side local port probing (`11434`, `9931`, `8080`, `1234`, `1337`, `8000`) is disabled.
  - Custom `base_url` requests must use `https://` and resolve to public IPs (SSRF protection).
  - Visitor Cloud API keys live only in browser `sessionStorage` and are passed per request (never stored in global server state or written to disk).
  - Visitor game boards are isolated by `X-Session-Id` with a 45-minute idle TTL and 200-session cap.

#### Free Tier vs. Always-On
- **Free Web Service:** Sleeps after ~15 min idle; first visit takes ~30–60s to wake. In-memory scores/sessions reset on sleep/restart.
- **Starter / Always-On:** Zero cold start; ideal for demos and hackathons.

#### Optional Hosted Demo Key
Set `HOSTED_DEMO_API_KEY` in the Render dashboard (`sync: false`). Visitors get a rate-limited **Hosted Demo** option (`HOSTED_DEMO_RATE_PER_MIN`, `HOSTED_DEMO_TURN_CAP`) without entering a key.

### 5.2 Vercel (Optional Split Hosting)
- Deploy `web/` on Vercel (`Build: npm run build`, `Output: dist`).
- Host `server.py` on Render (same `render.yaml`) and proxy `/api/*` via `vercel.json` rewrites to your Render URL.

### 5.3 Connecting Your Local PC from a Hosted Site
In the Model Modal, pick **Connect My Local PC (Browser-Direct)**. Your browser calls `http://127.0.0.1:<port>` directly using `GET /api/games/{game_id}/prompt-context` and submits only the chosen action to `POST /api/games/{game_id}/apply-external-decision` (server-authoritative validation):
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

---

## 6. Hard Guardrails

1. **Never modify core CLI files** (`game.py`, `world_model.py`, `updater.py`, `query.py`, `extractor.py`, `agent.py`, `mock_agent.py`, `main.py`, `config.py`, `requirements.txt`, `README.md`). Wrap them inside `games/classic_dungeon.py`.
2. **CLI compatibility:** `python main.py` and `python main.py --mock` must remain untouched and functional.
3. **Spoiler & secret hygiene:** Never expose unflipped ground-truth positions in `/state` or `prompt-context` while rounds are active (except `team_words_left`/`trap_word` inside `prompt-context` only for `ai_spymaster`). Never store or log user API keys server-side.
4. **Snapshot isolation:** Always `copy.deepcopy(world_slice)` before recording or emitting snapshots, and reset `mock_agent._step_index["i"] = 0` before every mock run.

---

## 7. Design System — Cozy Tabletop Dungeon (Direction A)

- **Palette:** Cream `#FBF6EC`, Parchment `#F2E8D5`, Border `#DDD0B8`, Wood `#8C6239`, Ink `#2C221A`, Forest `#3B7A57`, Gold `#D98A2B`, Terracotta `#C84B31`.
- **Fonts (Google Fonts):** Display `Fraunces`, UI `Nunito`, Code/JSON `JetBrains Mono`.
- **Motion:** Use `motion` (`motion/react`), never legacy `framer-motion`. Wrap the app in `<MotionConfig reducedMotion="user">`. Use `<AnimatePresence mode="wait">` for view transitions and `layoutId` for the explorer pawn and tab pills.
- **Drawers:** Use `@base-ui/react/drawer`, never `vaul`.
