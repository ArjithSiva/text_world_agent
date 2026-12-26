# Text World Agent — Project Rules

## Stack
- **Core CLI Engine (Untouched):** Pure Python (`game.py`, `world_model.py`, `updater.py`, `query.py`, `extractor.py`, `agent.py`, `mock_agent.py`, `main.py`, `config.py`). Dependencies live in `requirements.txt`.
- **Web Bridge:** FastAPI + `httpx` + `uvicorn` in `server.py`, dependencies in `requirements-web.txt`.
- **Frontend (`web/`):** React 19, TypeScript, Vite, Tailwind CSS v4, `motion`, `@formkit/auto-animate`, `@base-ui/react`, `lucide-react`.

## Hard Guardrails
1. **Never modify core CLI files** (`game.py`, `world_model.py`, `updater.py`, `query.py`, `extractor.py`, `agent.py`, `mock_agent.py`, `main.py`, `config.py`, `requirements.txt`). Wrap them inside `server.py`.
2. **CLI compatibility:** `python main.py` and `python main.py --mock` must remain untouched and functional.
3. **CPU-only compliance note:** Local inference defaults to Ollama (`127.0.0.1:11434`). Other local runtimes (`9931`, `8080`, `1234`, `1337`, `8000`) and cloud APIs are optional fallbacks; cloud API keys live in session memory only and are never written to disk or committed.
4. **Snapshot isolation:** Always `copy.deepcopy(world_slice)` before recording or emitting snapshots, and reset `mock_agent._step_index["i"] = 0` before every mock run.

## Design System — Cozy Tabletop Dungeon (Direction A)
- **Palette:** Cream `#FBF6EC`, Parchment `#F2E8D5`, Border `#DDD0B8`, Wood `#8C6239`, Ink `#2C221A`, Forest `#3B7A57`, Gold `#D98A2B`, Terracotta `#C84B31`.
- **Fonts (Google Fonts):** Display `Fraunces`, UI `Nunito`, Code/JSON `JetBrains Mono`.
- **Motion:** Use `motion` (`motion/react`), never legacy `framer-motion`. Wrap the app in `<MotionConfig reducedMotion="user">`. Use `<AnimatePresence mode="wait">` for view transitions and `layoutId` for the explorer pawn and tab pills.
- **Drawers:** Use `@base-ui/react/drawer`, never `vaul`.
