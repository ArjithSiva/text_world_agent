"""
server.py — Thin FastAPI bridge for the Tabletop AI Game Shelf (Milestone 2).

Uses APIRouter under /api/games/* while all rules, belief tracking, and mock
logic live inside games/. Original CLI files stay 100% untouched.
"""

from __future__ import annotations

import asyncio
import json
import os
import time
from typing import Any, Optional

import httpx
from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import agent as ollama_agent
from config import MAX_STEPS, OLLAMA_MODEL, OLLAMA_URL, REQUEST_TIMEOUT
from games import GAME_CLASSES, create_game, list_games_meta
from games.base import BaseGame, extract_json_object

app = FastAPI(title="Text World Agent — Tabletop AI Game Shelf", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

LOCAL_PROVIDERS = [
    {"id": "ollama", "label": "Ollama", "kind": "ollama", "base_url": "http://127.0.0.1:11434", "probe_url": "http://127.0.0.1:11434/api/tags", "port": 11434},
    {"id": "llama_app", "label": "Llama App (9931)", "kind": "openai", "base_url": "http://127.0.0.1:9931", "probe_url": "http://127.0.0.1:9931/v1/models", "port": 9931},
    {"id": "llama_server", "label": "llama-server (8080)", "kind": "openai", "base_url": "http://127.0.0.1:8080", "probe_url": "http://127.0.0.1:8080/v1/models", "port": 8080},
    {"id": "lm_studio", "label": "LM Studio (1234)", "kind": "openai", "base_url": "http://127.0.0.1:1234", "probe_url": "http://127.0.0.1:1234/v1/models", "port": 1234},
    {"id": "jan", "label": "Jan (1337)", "kind": "openai", "base_url": "http://127.0.0.1:1337", "probe_url": "http://127.0.0.1:1337/v1/models", "port": 1337},
    {"id": "vllm", "label": "vLLM (8000)", "kind": "openai", "base_url": "http://127.0.0.1:8000", "probe_url": "http://127.0.0.1:8000/v1/models", "port": 8000},
]

CLOUD_PRESETS = {
    "openai": {"label": "OpenAI", "base_url": "https://api.openai.com/v1", "default_model": "gpt-4o-mini"},
    "gemini": {"label": "Gemini", "base_url": "https://generativelanguage.googleapis.com/v1beta/openai", "default_model": "gemini-2.5-flash"},
    "openrouter": {"label": "OpenRouter", "base_url": "https://openrouter.ai/api/v1", "default_model": "meta-llama/llama-3.3-70b-instruct:free"},
    "groq": {"label": "Groq", "base_url": "https://api.groq.com/openai/v1", "default_model": "llama-3.3-70b-versatile"},
    "custom": {"label": "Custom OpenAI-Compatible", "base_url": "", "default_model": ""},
}

PERSONA_PROMPTS = {
    "classic": "Speak concisely as a clever, calm tabletop explorer.",
    "knight": "Speak like a dramatic medieval knight (brief, 1 sentence max).",
    "intern": "Speak like a slightly nervous intern on their first dungeon shift (brief, 1 sentence max).",
    "speedrunner": "Speak like a sarcastic speedrunner chasing a world record (brief, 1 sentence max).",
}

# In-memory only: cloud API keys are never written to disk
_session_cloud: dict[str, str] = {"provider": "openai", "base_url": "", "model": "", "api_key": ""}

# Live game instances per game_id
_games: dict[str, BaseGame] = {gid: create_game(gid) for gid in GAME_CLASSES}
_recorded_sessions: set[str] = set()

# Scoreboard keyed by (game_id, model_name, provider, mode)
_scoreboard: dict[tuple[str, str, str, str], dict[str, Any]] = {
    ("classic_dungeon", "Mock Agent (Sample Log)", "mock", "pure"): {
        "id": "baseline-mock",
        "game_id": "classic_dungeon",
        "game_title": "Classic Dungeon",
        "model": "Mock Agent (Sample Log)",
        "provider": "mock",
        "mode": "pure",
        "steps": 7,
        "duration_s": 0.1,
        "fallbacks": 0,
        "assisted": False,
        "won": True,
        "timestamp": "Baseline",
    }
}


async def _probe_provider(client: httpx.AsyncClient, spec: dict[str, Any]) -> dict[str, Any]:
    t0 = time.perf_counter()
    try:
        resp = await client.get(spec["probe_url"])
        latency_ms = round((time.perf_counter() - t0) * 1000)
        if resp.status_code != 200:
            return {**spec, "online": False, "models": [], "latency_ms": latency_ms, "error": f"HTTP {resp.status_code}"}
        data = resp.json()
        models = (
            [m.get("name", "") for m in data.get("models", []) if m.get("name")]
            if spec["kind"] == "ollama"
            else [m.get("id", "") for m in data.get("data", []) if m.get("id")]
        )
        return {**spec, "online": True, "models": models, "latency_ms": latency_ms}
    except Exception as exc:
        return {**spec, "online": False, "models": [], "latency_ms": None, "error": type(exc).__name__}


async def _discover_local(custom_url: Optional[str] = None) -> list[dict[str, Any]]:
    specs = list(LOCAL_PROVIDERS)
    if custom_url:
        cleaned = custom_url.rstrip("/")
        specs.append({"id": "custom_local", "label": "Custom Local", "kind": "openai", "base_url": cleaned, "probe_url": f"{cleaned}/v1/models", "port": None})
    async with httpx.AsyncClient(timeout=0.55) as client:
        return await asyncio.gather(*(_probe_provider(client, s) for s in specs))


def _make_llm_callback(game: BaseGame, provider: str, model: str, custom_base_url: Optional[str] = None):
    def _call(system_prompt: str, world_slice: dict[str, Any], persona: str, hint: Optional[str]) -> dict[str, Any]:
        if provider == "mock":
            return game.mock_decide(world_slice, persona)

        flavor = PERSONA_PROMPTS.get(persona, PERSONA_PROMPTS["classic"])
        hint_line = f'\nHuman co-op hint: "{hint}".' if hint else ""
        full_sys = f"{system_prompt}\nPersona for 'reason' field ONLY: {flavor}{hint_line}"
        user_msg = f"State (JSON):\n{json.dumps(world_slice, indent=2)}\nReturn ONLY valid JSON."

        if provider == "ollama":
            if game.id == "classic_dungeon" and not hint:
                dec = ollama_agent.decide_action(world_slice, model)
                dec["fallback"] = str(dec.get("reason", "")).startswith("[fallback:")
                return dec
            payload = {
                "model": model,
                "messages": [{"role": "system", "content": full_sys}, {"role": "user", "content": user_msg}],
                "stream": False,
                "options": {"temperature": 0.25},
                "think": False,
            }
            with httpx.Client(timeout=REQUEST_TIMEOUT) as client:
                resp = client.post(OLLAMA_URL, json=payload)
                resp.raise_for_status()
                content = resp.json()["message"]["content"]
            try:
                parsed = extract_json_object(content)
                parsed.setdefault("fallback", False)
                return parsed
            except Exception as exc:
                return {"action": (world_slice.get("allowed_actions") or [""])[0], "reason": f"[fallback: {exc}]", "fallback": True}

        if provider == "cloud":
            if not _session_cloud["api_key"] or not _session_cloud["base_url"]:
                raise ValueError("Cloud API key is not configured for this session.")
            base_url, api_key, use_model = _session_cloud["base_url"], _session_cloud["api_key"], (model or _session_cloud["model"])
        else:
            spec = next((p for p in LOCAL_PROVIDERS if p["id"] == provider), None)
            base_url = (custom_base_url or (spec["base_url"] if spec else "")).strip()
            api_key, use_model = "", model
            if not base_url:
                raise ValueError(f"Unknown provider: {provider}")

        url = base_url.rstrip("/")
        if not url.endswith("/v1") and "/openai" not in url:
            url = f"{url}/v1"
        headers = {"Content-Type": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        payload = {
            "model": use_model,
            "messages": [{"role": "system", "content": full_sys}, {"role": "user", "content": user_msg}],
            "temperature": 0.25,
        }
        with httpx.Client(timeout=120.0) as client:
            resp = client.post(f"{url}/chat/completions", json=payload, headers=headers)
            resp.raise_for_status()
            content = resp.json()["choices"][0]["message"]["content"]
        try:
            parsed = extract_json_object(content)
            parsed.setdefault("fallback", False)
            return parsed
        except Exception as exc:
            return {"action": (world_slice.get("allowed_actions") or [""])[0], "reason": f"[fallback: {exc}]", "fallback": True}

    return _call


def _mode_label(game: BaseGame) -> str:
    if game.mode == "coop":
        return "coop"
    return "assisted" if game.assisted else "pure"


def _maybe_record_score(game: BaseGame) -> None:
    entry = game.base_score_entry()
    if entry and entry["id"] not in _recorded_sessions:
        _recorded_sessions.add(entry["id"])
        mode = _mode_label(game)
        entry["mode"] = mode
        key = (entry["game_id"], entry["model"], entry["provider"], mode)
        existing = _scoreboard.get(key)
        # Keep the best run (prefer won, then fewer steps)
        if (
            not existing
            or (entry["won"] and not existing["won"])
            or (entry["won"] == existing["won"] and entry["steps"] < existing["steps"])
        ):
            _scoreboard[key] = entry


def _get_game(game_id: str) -> BaseGame:
    game = _games.get(game_id)
    if not game:
        raise HTTPException(status_code=404, detail=f"Unknown game: {game_id}")
    return game


# ---------------------------------------------------------------------------
# Request Models
# ---------------------------------------------------------------------------

class NewGameReq(BaseModel):
    provider: str = "mock"
    model: str = "Mock Agent"
    persona: str = "knight"
    max_steps: int = MAX_STEPS
    options: dict[str, Any] = {}


class StepAIReq(BaseModel):
    hint: Optional[str] = None
    persona: Optional[str] = None
    provider: Optional[str] = None
    model: Optional[str] = None
    base_url: Optional[str] = None


class CloudConfigReq(BaseModel):
    provider: str = "openai"
    base_url: str = ""
    model: str = ""
    api_key: str = ""


# ---------------------------------------------------------------------------
# Shared Routes
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health():
    return {"status": "ok", "games": list(GAME_CLASSES.keys())}


@app.get("/api/models")
async def get_models(custom_url: Optional[str] = None):
    providers = await _discover_local(custom_url=custom_url)
    active_local = next((p for p in providers if p["online"] and p["models"]), None)
    return {
        "default_ollama_model": OLLAMA_MODEL,
        "providers": providers,
        "recommended_provider": active_local["id"] if active_local else ("cloud" if _session_cloud["api_key"] else "mock"),
        "recommended_model": (
            active_local["models"][0]
            if active_local
            else (_session_cloud["model"] if _session_cloud["api_key"] else "Mock Agent")
        ),
        "cloud_configured": bool(_session_cloud["api_key"]),
        "cloud_preset_keys": CLOUD_PRESETS,
        "cloud_active": {"provider": _session_cloud["provider"], "model": _session_cloud["model"], "base_url": _session_cloud["base_url"]},
        "any_local_online": any(p["online"] for p in providers),
        "personas": list(PERSONA_PROMPTS.keys()),
    }


@app.post("/api/cloud/configure")
def configure_cloud(req: CloudConfigReq):
    preset = CLOUD_PRESETS.get(req.provider, CLOUD_PRESETS["custom"])
    _session_cloud["provider"] = req.provider
    _session_cloud["base_url"] = req.base_url.strip() or preset["base_url"]
    _session_cloud["model"] = req.model.strip() or preset["default_model"]
    _session_cloud["api_key"] = req.api_key.strip()
    return {"configured": bool(_session_cloud["api_key"]), "provider": _session_cloud["provider"], "model": _session_cloud["model"], "base_url": _session_cloud["base_url"]}


@app.post("/api/cloud/clear")
def clear_cloud():
    _session_cloud["api_key"] = ""
    return {"configured": False}


@app.get("/api/sample-replay")
def get_sample_replay():
    transcript_path = os.path.join("sample_logs", "transcript.jsonl")
    final_path = os.path.join("sample_logs", "world_model_final.json")
    steps = []
    if os.path.exists(transcript_path):
        with open(transcript_path, "r", encoding="utf-8") as f:
            steps = [json.loads(line) for line in f if line.strip()]
    final_model = {}
    if os.path.exists(final_path):
        with open(final_path, "r", encoding="utf-8") as f:
            final_model = json.load(f)
    return {"steps": steps, "final_world_model": final_model}


@app.get("/api/scoreboard")
def get_scoreboard(game_id: Optional[str] = None):
    runs = [r for r in _scoreboard.values() if not game_id or r.get("game_id") == game_id]
    runs.sort(key=lambda r: (r["game_id"], not r["won"], r["steps"]))
    return {"runs": runs}


# ---------------------------------------------------------------------------
# Pluggable Multi-Game APIRouter (/api/games/*)
# ---------------------------------------------------------------------------

games_router = APIRouter(prefix="/api/games", tags=["games"])


@games_router.get("")
def list_games():
    return {"games": list_games_meta()}


@games_router.post("/{game_id}/new")
def new_game_for(game_id: str, req: NewGameReq):
    game = _get_game(game_id)
    return game.reset(provider=req.provider, model=req.model, persona=req.persona, max_steps=req.max_steps, **req.options)


@games_router.get("/{game_id}/state")
def get_game_state_for(game_id: str):
    return _get_game(game_id).get_state()


@games_router.post("/{game_id}/step-ai")
async def step_ai_for(game_id: str, req: StepAIReq):
    game = _get_game(game_id)
    prov = req.provider or game.provider
    mod = req.model or game.model
    per = req.persona or game.persona
    game.provider = prov
    game.model = mod
    llm_cb = _make_llm_callback(game, prov, mod, req.base_url)
    try:
        state = await asyncio.to_thread(game.step_ai, llm_cb, per, (req.hint or "").strip() or None)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"AI step failed ({prov}): {exc}")
    _maybe_record_score(game)
    return state


@games_router.post("/{game_id}/step-human")
def step_human_for(game_id: str, payload: dict[str, Any]):
    game = _get_game(game_id)
    state = game.step_human(payload)
    _maybe_record_score(game)
    return state


app.include_router(games_router)

# Backward-compatible aliases for Classic Dungeon (/api/game/*)
@app.get("/api/game/state")
def legacy_state():
    return _get_game("classic_dungeon").get_state()


@app.post("/api/game/new")
def legacy_new(req: NewGameReq):
    return new_game_for("classic_dungeon", req)


@app.post("/api/game/step")
async def legacy_step(req: StepAIReq):
    return await step_ai_for("classic_dungeon", req)


@app.post("/api/game/human-action")
def legacy_human(payload: dict[str, Any]):
    return step_human_for("classic_dungeon", payload)


# Serve built frontend if present
_WEB_DIST = os.path.join(os.path.dirname(__file__), "web", "dist")
if os.path.isdir(_WEB_DIST):
    app.mount("/assets", StaticFiles(directory=os.path.join(_WEB_DIST, "assets")), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        candidate = os.path.join(_WEB_DIST, full_path)
        if full_path and os.path.isfile(candidate):
            return FileResponse(candidate)
        return FileResponse(os.path.join(_WEB_DIST, "index.html"))
