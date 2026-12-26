# Text World Agent — Project Rules

## Stack
- **Core CLI Engine (Untouched):** Pure Python (`game.py`, `world_model.py`, `updater.py`, `query.py`, `extractor.py`, `agent.py`, `mock_agent.py`, `main.py`, `config.py`). Dependencies live in `requirements.txt`.
- **Pluggable Game Shelf (`games/`):**
  - `classic_dungeon` — wraps the untouched original 4-room CLI pipeline (+ Replay Mode from `sample_logs/`)
  - `twin_explorers` — 6-room True Co-Op dungeon (Human Scout + AI Locksmith)
  - `parchment_spymaster` — 4×4 Co-Op word deduction with Role Swap & spoiler redaction
  - `mimic_relic_grid` — 5×5 Vs. AI / Co-Op grid with proximity clues, 3 hearts & live AI belief grid
- **Web Bridge (`server.py`):** FastAPI + `httpx` + `uvicorn` (`requirements-web.txt`). Uses `APIRouter` under `/api/games/*`, per-session `X-Session-Id` isolation (45-min idle TTL, max 200 sessions), and bounded rate-limit buckets.
- **Hosting & Modes:**
  - `APP_MODE=local` (default): probes local runtimes (`11434`, `9931`, `8080`, `1234`, `1337`, `8000`).
  - `APP_MODE=hosted`: disables server-side local port probing, enforces HTTPS + public-IP SSRF checks on custom URLs, supports optional `HOSTED_DEMO_API_KEY`, and keeps visitor Cloud API keys in browser `sessionStorage` only (passed per request).
  - **Browser-Direct Local PC mode:** Frontend calls visitor's `http://127.0.0.1:<port>` directly using `GET /api/games/{game_id}/prompt-context` and submits only the chosen action to `POST /api/games/{game_id}/apply-external-decision` (server-authoritative validation).
  - Deployment files: `render.yaml` (`plan: free`, `APP_MODE=hosted`) and `DEPLOY.md`.
- **Frontend (`web/`):** React 19, TypeScript, Vite, Tailwind CSS v4, `motion`, `@formkit/auto-animate`, `@base-ui/react`, `lucide-react`.

## Hard Guardrails
1. **Never modify core CLI files** (`game.py`, `world_model.py`, `updater.py`, `query.py`, `extractor.py`, `agent.py`, `mock_agent.py`, `main.py`, `config.py`, `requirements.txt`, `README.md`). Wrap them inside `games/classic_dungeon.py`.
2. **CLI compatibility:** `python main.py` and `python main.py --mock` must remain untouched and functional.
3. **Spoiler & secret hygiene:** Never expose unflipped ground-truth positions in `/state` or `prompt-context` while rounds are active (except `team_words_left`/`trap_word` inside `prompt-context` only for `ai_spymaster`). Never store or log user API keys server-side.
4. **Snapshot isolation:** Always `copy.deepcopy(world_slice)` before recording or emitting snapshots, and reset `mock_agent._step_index["i"] = 0` before every mock run.

## Design System — Cozy Tabletop Dungeon (Direction A)
- **Palette:** Cream `#FBF6EC`, Parchment `#F2E8D5`, Border `#DDD0B8`, Wood `#8C6239`, Ink `#2C221A`, Forest `#3B7A57`, Gold `#D98A2B`, Terracotta `#C84B31`.
- **Fonts (Google Fonts):** Display `Fraunces`, UI `Nunito`, Code/JSON `JetBrains Mono`.
- **Motion:** Use `motion` (`motion/react`), never legacy `framer-motion`. Wrap the app in `<MotionConfig reducedMotion="user">`. Use `<AnimatePresence mode="wait">` for view transitions and `layoutId` for the explorer pawn and tab pills.
- **Drawers:** Use `@base-ui/react/drawer`, never `vaul`.
