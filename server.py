"""
server.py — Hosting-ready FastAPI bridge for the Tabletop AI Game Shelf.

Supports APP_MODE=local (default) and APP_MODE=hosted:
  - local:  probes local LLM runtimes (11434, 9931, 8080, 1234, 1337, 8000).
  - hosted: disables local port probing, enforces strict HTTPS + public-IP SSRF
            validation on any custom base_url, supports optional per-IP rate-
            limited HOSTED_DEMO_API_KEY, and isolates every visitor by
            X-Session-Id with bounded TTL & session cap.

Original CLI files stay 100% untouched.
"""

from __future__ import annotations

import asyncio
import ipaddress
import json
import os
import socket
import time
from typing import Any, Optional
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import agent as ollama_agent
from config import MAX_STEPS, OLLAMA_MODEL, OLLAMA_URL, REQUEST_TIMEOUT
from games import GAME_CLASSES, create_game, list_games_meta
from games.base import BaseGame, extract_json_object

APP_MODE = os.getenv("APP_MODE", "local").strip().lower()
if APP_MODE not in ("local", "hosted"):
    APP_MODE = "local"

HOSTED_DEMO_API_KEY = os.getenv("HOSTED_DEMO_API_KEY", "").strip()
HOSTED_DEMO_PROVIDER = os.getenv("HOSTED_DEMO_PROVIDER", "gemini").strip().lower()
HOSTED_DEMO_MODEL = os.getenv("HOSTED_DEMO_MODEL", "").strip()
HOSTED_DEMO_RATE_PER_MIN = int(os.getenv("HOSTED_DEMO_RATE_PER_MIN", "20"))
HOSTED_DEMO_TURN_CAP = int(os.getenv("HOSTED_DEMO_TURN_CAP", "20"))

SESSION_TTL_SECONDS = 45 * 60
MAX_SESSIONS = 200
MAX_RATE_BUCKETS = 1000

app = FastAPI(title="Text World Agent — Tabletop AI Game Shelf", version="2.1.0")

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

# ---------------------------------------------------------------------------
# Bounded Per-Session Store & Rate Limiter (No Global Secret Keys!)
# ---------------------------------------------------------------------------

# sid -> {"last_seen": float, "games": dict[str, BaseGame], "recorded": set[str]}
_sessions: dict[str, dict[str, Any]] = {}
_rate_buckets: dict[str, list[float]] = {}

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


def _prune_sessions(now: float) -> None:
    expired = [sid for sid, data in _sessions.items() if now - data["last_seen"] > SESSION_TTL_SECONDS]
    for sid in expired:
        _sessions.pop(sid, None)
    if len(_sessions) > MAX_SESSIONS:
        oldest = sorted(_sessions.items(), key=lambda kv: kv[1]["last_seen"])
        for sid, _ in oldest[: len(_sessions) - MAX_SESSIONS]:
            _sessions.pop(sid, None)


def _get_session(x_session_id: Optional[str]) -> dict[str, Any]:
    now = time.time()
    _prune_sessions(now)
    sid = (x_session_id or "local-default").strip()[:64] or "local-default"
    if sid not in _sessions:
        _sessions[sid] = {
            "last_seen": now,
            "games": {gid: create_game(gid) for gid in GAME_CLASSES},
            "recorded": set(),
        }
    else:
        _sessions[sid]["last_seen"] = now
    return _sessions[sid]


def _get_game(game_id: str, x_session_id: Optional[str]) -> tuple[dict[str, Any], BaseGame]:
    if game_id not in GAME_CLASSES:
        raise HTTPException(status_code=404, detail=f"Unknown game: {game_id}")
    sess = _get_session(x_session_id)
    return sess, sess["games"][game_id]


def _check_demo_rate_limit(client_ip: str) -> None:
    now = time.time()
    if len(_rate_buckets) > MAX_RATE_BUCKETS:
        cutoff = now - 60
        for ip in list(_rate_buckets.keys()):
            if not _rate_buckets[ip] or _rate_buckets[ip][-1] < cutoff:
                _rate_buckets.pop(ip, None)
    hits = [t for t in _rate_buckets.get(client_ip, []) if now - t < 60]
    if len(hits) >= HOSTED_DEMO_RATE_PER_MIN:
        raise HTTPException(status_code=429, detail="Hosted demo rate limit reached. Try again in a minute or use your own API key.")
    hits.append(now)
    _rate_buckets[client_ip] = hits


# ---------------------------------------------------------------------------
# SSRF Validation (Used in hosted mode for any custom base_url)
# ---------------------------------------------------------------------------

def _is_disallowed_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    )


def _validate_public_https_url(raw_url: str) -> str:
    parsed = urlparse(raw_url.strip())
    if parsed.scheme != "https" or not parsed.hostname:
        raise HTTPException(status_code=400, detail="In hosted mode, custom base URLs must use HTTPS.")
    host = parsed.hostname.strip().lower()
    if host in ("localhost", "metadata.google.internal"):
        raise HTTPException(status_code=400, detail="Disallowed private or metadata hostname in hosted mode.")

    # Direct IP literal check (works offline without DNS)
    try:
        ip_obj = ipaddress.ip_address(host)
        if _is_disallowed_ip(ip_obj):
            raise HTTPException(status_code=400, detail="Disallowed private, loopback, or link-local IP address.")
        return raw_url.strip().rstrip("/")
    except ValueError:
        pass

    # DNS resolution check
    try:
        infos = socket.getaddrinfo(host, parsed.port or 443, type=socket.SOCK_STREAM)
    except socket.gaierror:
        raise HTTPException(status_code=400, detail="Could not resolve custom base URL hostname.")
    for info in infos:
        addr = info[4][0]
        try:
            ip_obj = ipaddress.ip_address(addr)
        except ValueError:
            continue
        if _is_disallowed_ip(ip_obj):
            raise HTTPException(status_code=400, detail="Custom base URL resolves to a disallowed private/loopback IP.")
    return raw_url.strip().rstrip("/")


def _sanitize_error(exc: Exception, secret: str = "") -> str:
    msg = str(exc)
    if secret and len(secret) >= 6:
        msg = msg.replace(secret, "[REDACTED]")
    return msg


# ---------------------------------------------------------------------------
# Provider Discovery & LLM Callback
# ---------------------------------------------------------------------------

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
    if APP_MODE == "hosted":
        return []
    specs = list(LOCAL_PROVIDERS)
    if custom_url:
        cleaned = custom_url.rstrip("/")
        specs.append({"id": "custom_local", "label": "Custom Local", "kind": "openai", "base_url": cleaned, "probe_url": f"{cleaned}/v1/models", "port": None})
    async with httpx.AsyncClient(timeout=0.55) as client:
        return await asyncio.gather(*(_probe_provider(client, s) for s in specs))


def _build_prompt_strings(game: BaseGame, world_slice: dict[str, Any], persona: str, hint: Optional[str] = None) -> tuple[str, str]:
    flavor = PERSONA_PROMPTS.get(persona, PERSONA_PROMPTS["classic"])
    hint_line = f'\nHuman co-op hint: "{hint}".' if hint else ""
    if game.id == "classic_dungeon":
        base_sys = ollama_agent.SYSTEM_PROMPT.strip()
    elif game.id == "parchment_spymaster":
        if world_slice.get("role") == "ai_spymaster":
            base_sys = (
                "You are the Spymaster in a 4x4 co-op word deduction game. "
                "Give a 1-word clue linking team_words_left while avoiding trap_word. "
                'Return ONLY JSON: {"clue": "WORD", "count": 2, "reason": "<short playful reason>"}'
            )
        else:
            base_sys = (
                "You are guessing parchment word cards in a 4x4 co-op deduction game from the Spymaster's clue. "
                "Choose ONLY ONE word from unrevealed_words. "
                'Return ONLY JSON: {"action": "<WORD>", "reason": "<short playful reason>"}'
            )
    elif game.id == "mimic_relic_grid":
        base_sys = (
            "You are playing Mimic & Relic Grid (5x5). Pick ONE unflipped tile coordinate from allowed_actions. "
            "Prefer safe_candidates and avoid flagged_mimics. "
            'Return ONLY JSON: {"action": "<TILE like C4>", "reason": "<short playful reason>"}'
        )
    else:
        base_sys = (
            "You are the AI Locksmith in a 2-player co-op dungeon. "
            "Your human teammate (Scout) controls the west pressure plate. "
            "Collect the key in key_alcove, go to vault_gate, unlock vault ONLY when plate_west_pressed is true, then enter grand_vault. "
            'Return ONLY JSON: {"action": "<one allowed_actions>", "reason": "<short playful reason>"}'
        )
    full_sys = f"{base_sys}\nPersona for 'reason' field ONLY: {flavor}{hint_line}"
    user_msg = f"State (JSON):\n{json.dumps(world_slice, indent=2)}\nReturn ONLY valid JSON."
    return full_sys, user_msg


def _make_llm_callback(
    game: BaseGame,
    provider: str,
    model: str,
    custom_base_url: Optional[str] = None,
    api_key: Optional[str] = None,
    cloud_provider: Optional[str] = None,
    client_ip: str = "unknown",
):
    def _call(system_prompt: str, world_slice: dict[str, Any], persona: str, hint: Optional[str]) -> dict[str, Any]:
        if provider == "mock":
            return game.mock_decide(world_slice, persona)

        if provider == "hosted_demo":
            if not HOSTED_DEMO_API_KEY:
                raise HTTPException(status_code=400, detail="Hosted demo key is not configured on this server.")
            _check_demo_rate_limit(client_ip)
            if game.step_count >= HOSTED_DEMO_TURN_CAP:
                raise HTTPException(status_code=429, detail=f"Hosted demo turn cap ({HOSTED_DEMO_TURN_CAP}) reached for this game.")
            preset = CLOUD_PRESETS.get(HOSTED_DEMO_PROVIDER, CLOUD_PRESETS["gemini"])
            base_url = preset["base_url"]
            use_key = HOSTED_DEMO_API_KEY
            use_model = HOSTED_DEMO_MODEL or preset["default_model"]
        elif provider == "cloud":
            preset = CLOUD_PRESETS.get((cloud_provider or "openai").lower(), CLOUD_PRESETS["custom"])
            base_url = (custom_base_url or preset["base_url"]).strip()
            use_key = (api_key or "").strip()
            use_model = (model or preset["default_model"]).strip()
            if not use_key:
                raise HTTPException(status_code=400, detail="Provide your API key for Cloud mode (kept in browser sessionStorage only).")
            if not base_url:
                raise HTTPException(status_code=400, detail="Provide a valid base URL for the selected cloud provider.")
            if APP_MODE == "hosted":
                base_url = _validate_public_https_url(base_url)
        elif provider == "ollama":
            if APP_MODE == "hosted":
                raise HTTPException(status_code=400, detail="Server-side Ollama is disabled in hosted mode. Use 'Connect My Local PC (Browser-Direct)' instead.")
            if game.id == "classic_dungeon" and not hint:
                dec = ollama_agent.decide_action(world_slice, model)
                dec["fallback"] = str(dec.get("reason", "")).startswith("[fallback:")
                return dec
            full_sys, user_msg = _build_prompt_strings(game, world_slice, persona, hint)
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
        else:
            if APP_MODE == "hosted":
                raise HTTPException(status_code=400, detail="Server-side local providers are disabled in hosted mode. Use Browser-Direct mode instead.")
            spec = next((p for p in LOCAL_PROVIDERS if p["id"] == provider), None)
            base_url = (custom_base_url or (spec["base_url"] if spec else "")).strip()
            use_key, use_model = "", model
            if not base_url:
                raise HTTPException(status_code=400, detail=f"Unknown provider: {provider}")

        full_sys, user_msg = _build_prompt_strings(game, world_slice, persona, hint)
        url = base_url.rstrip("/")
        if not url.endswith("/v1") and "/openai" not in url:
            url = f"{url}/v1"
        headers = {"Content-Type": "application/json"}
        if use_key:
            headers["Authorization"] = f"Bearer {use_key}"
        payload = {
            "model": use_model,
            "messages": [{"role": "system", "content": full_sys}, {"role": "user", "content": user_msg}],
            "temperature": 0.25,
        }
        try:
            with httpx.Client(timeout=120.0) as client:
                resp = client.post(f"{url}/chat/completions", json=payload, headers=headers)
                resp.raise_for_status()
                content = resp.json()["choices"][0]["message"]["content"]
        except Exception as exc:
            raise RuntimeError(_sanitize_error(exc, use_key)) from None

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


def _maybe_record_score(sess: dict[str, Any], game: BaseGame) -> None:
    entry = game.base_score_entry()
    if entry and entry["id"] not in sess["recorded"]:
        sess["recorded"].add(entry["id"])
        mode = _mode_label(game)
        entry["mode"] = mode
        key = (entry["game_id"], entry["model"], entry["provider"], mode)
        existing = _scoreboard.get(key)
        if (
            not existing
            or (entry["won"] and not existing["won"])
            or (entry["won"] == existing["won"] and entry["steps"] < existing["steps"])
        ):
            _scoreboard[key] = entry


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
    api_key: Optional[str] = None
    cloud_provider: Optional[str] = None


class ExternalDecisionReq(BaseModel):
    action: str = ""
    reason: str = ""
    persona: Optional[str] = None
    model: Optional[str] = None
    hint: Optional[str] = None
    raw_fallback: bool = False


# ---------------------------------------------------------------------------
# Shared Routes
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "app_mode": APP_MODE,
        "demo_available": bool(HOSTED_DEMO_API_KEY),
        "games": list(GAME_CLASSES.keys()),
        "active_sessions": len(_sessions),
    }


@app.get("/api/models")
async def get_models(custom_url: Optional[str] = None):
    if APP_MODE == "hosted" and custom_url:
        raise HTTPException(status_code=400, detail="Server-side URL probing is disabled in hosted mode.")
    providers = await _discover_local(custom_url=custom_url)
    active_local = next((p for p in providers if p["online"] and p["models"]), None)
    demo_ok = bool(HOSTED_DEMO_API_KEY)
    return {
        "app_mode": APP_MODE,
        "demo_available": demo_ok,
        "demo_provider": HOSTED_DEMO_PROVIDER if demo_ok else None,
        "demo_model": (HOSTED_DEMO_MODEL or CLOUD_PRESETS.get(HOSTED_DEMO_PROVIDER, {}).get("default_model", "")) if demo_ok else None,
        "default_ollama_model": OLLAMA_MODEL,
        "providers": providers,
        "recommended_provider": active_local["id"] if active_local else ("hosted_demo" if demo_ok else "mock"),
        "recommended_model": (
            active_local["models"][0]
            if active_local
            else ((HOSTED_DEMO_MODEL or "Demo Model") if demo_ok else "Mock Agent")
        ),
        "cloud_preset_keys": CLOUD_PRESETS,
        "any_local_online": any(p["online"] for p in providers),
        "personas": list(PERSONA_PROMPTS.keys()),
    }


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
def new_game_for(game_id: str, req: NewGameReq, x_session_id: Optional[str] = Header(default=None)):
    _, game = _get_game(game_id, x_session_id)
    return game.reset(provider=req.provider, model=req.model, persona=req.persona, max_steps=req.max_steps, **req.options)


@games_router.get("/{game_id}/state")
def get_game_state_for(game_id: str, x_session_id: Optional[str] = Header(default=None)):
    _, game = _get_game(game_id, x_session_id)
    return game.get_state()


@games_router.get("/{game_id}/prompt-context")
def get_prompt_context(
    game_id: str,
    persona: Optional[str] = None,
    hint: Optional[str] = None,
    x_session_id: Optional[str] = Header(default=None),
):
    _, game = _get_game(game_id, x_session_id)
    ws = game.get_world_slice()
    sys_p, user_p = _build_prompt_strings(game, ws, persona or game.persona, (hint or "").strip() or None)
    return {
        "game_id": game.id,
        "system_prompt": sys_p,
        "user_prompt": user_p,
        "world_slice": ws,
        "allowed_actions": game.allowed_actions(),
    }


@games_router.post("/{game_id}/apply-external-decision")
def apply_external_decision(
    game_id: str,
    req: ExternalDecisionReq,
    x_session_id: Optional[str] = Header(default=None),
):
    sess, game = _get_game(game_id, x_session_id)
    allowed = game.allowed_actions()
    chosen = req.action.strip()
    is_fallback = req.raw_fallback
    reason = req.reason.strip()
    if chosen not in allowed:
        chosen = allowed[0]
        is_fallback = True
        reason = f"[fallback: external action {req.action!r} not in allowed_actions] {reason}".strip()
    if req.model:
        game.model = req.model
    game.provider = "browser_direct"

    def _external_cb(_sys, _ws, _per, _hint):
        return {"action": chosen, "reason": reason or f"Browser-Direct chose {chosen}.", "fallback": is_fallback}

    state = game.step_ai(_external_cb, req.persona or game.persona, (req.hint or "").strip() or None)
    _maybe_record_score(sess, game)
    return state


@games_router.post("/{game_id}/step-ai")
async def step_ai_for(
    game_id: str,
    req: StepAIReq,
    request: Request,
    x_session_id: Optional[str] = Header(default=None),
):
    sess, game = _get_game(game_id, x_session_id)
    prov = req.provider or game.provider
    mod = req.model or game.model
    per = req.persona or game.persona
    game.provider = prov
    game.model = mod
    client_ip = request.client.host if request.client else "unknown"
    llm_cb = _make_llm_callback(
        game=game,
        provider=prov,
        model=mod,
        custom_base_url=req.base_url,
        api_key=req.api_key,
        cloud_provider=req.cloud_provider,
        client_ip=client_ip,
    )
    try:
        state = await asyncio.to_thread(game.step_ai, llm_cb, per, (req.hint or "").strip() or None)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"AI step failed ({prov}): {_sanitize_error(exc, req.api_key or '')}")
    _maybe_record_score(sess, game)
    return state


@games_router.post("/{game_id}/step-human")
def step_human_for(
    game_id: str,
    payload: dict[str, Any],
    x_session_id: Optional[str] = Header(default=None),
):
    sess, game = _get_game(game_id, x_session_id)
    state = game.step_human(payload)
    _maybe_record_score(sess, game)
    return state


app.include_router(games_router)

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
