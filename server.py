"""
server.py — Lightweight FastAPI bridge for the Text World Agent web GUI.

Wraps the untouched core CLI modules (game.py, world_model.py, updater.py,
query.py, extractor.py, agent.py, mock_agent.py, config.py) without modifying
any of them. Provides:
  - Concurrent local LLM auto-discovery (Ollama, Llama App / llama.cpp,
    llama-server, LM Studio, Jan, vLLM, custom OpenAI-compatible URL)
  - Session-only cloud API key fallback (OpenAI, Gemini, OpenRouter, Groq, custom)
  - Step-by-step live game control (play, step, human takeover, whisper hint,
    persona flavor, reset)
  - Sample Replay Mode from sample_logs/
  - In-memory Ghost Race scoreboard
"""

from __future__ import annotations

import asyncio
import copy
import json
import os
import re
import time
import uuid
from typing import Any, Optional

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import agent as ollama_agent
import mock_agent
from config import MAX_STEPS, OBJECTIVE, OLLAMA_MODEL
from extractor import extract
from game import TextAdventureGame
from query import build_world_slice
from updater import update
from world_model import WorldModel

app = FastAPI(title="Text World Agent Web Bridge", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Provider Discovery & Presets
# ---------------------------------------------------------------------------

LOCAL_PROVIDERS = [
    {
        "id": "ollama",
        "label": "Ollama",
        "kind": "ollama",
        "base_url": "http://127.0.0.1:11434",
        "probe_url": "http://127.0.0.1:11434/api/tags",
        "port": 11434,
    },
    {
        "id": "llama_app",
        "label": "Llama App (9931)",
        "kind": "openai",
        "base_url": "http://127.0.0.1:9931",
        "probe_url": "http://127.0.0.1:9931/v1/models",
        "port": 9931,
    },
    {
        "id": "llama_server",
        "label": "llama-server (8080)",
        "kind": "openai",
        "base_url": "http://127.0.0.1:8080",
        "probe_url": "http://127.0.0.1:8080/v1/models",
        "port": 8080,
    },
    {
        "id": "lm_studio",
        "label": "LM Studio (1234)",
        "kind": "openai",
        "base_url": "http://127.0.0.1:1234",
        "probe_url": "http://127.0.0.1:1234/v1/models",
        "port": 1234,
    },
    {
        "id": "jan",
        "label": "Jan (1337)",
        "kind": "openai",
        "base_url": "http://127.0.0.1:1337",
        "probe_url": "http://127.0.0.1:1337/v1/models",
        "port": 1337,
    },
    {
        "id": "vllm",
        "label": "vLLM (8000)",
        "kind": "openai",
        "base_url": "http://127.0.0.1:8000",
        "probe_url": "http://127.0.0.1:8000/v1/models",
        "port": 8000,
    },
]

CLOUD_PRESETS = {
    "openai": {
        "label": "OpenAI",
        "base_url": "https://api.openai.com/v1",
        "default_model": "gpt-4o-mini",
    },
    "gemini": {
        "label": "Gemini",
        "base_url": "https://generativelanguage.googleapis.com/v1beta/openai",
        "default_model": "gemini-2.5-flash",
    },
    "openrouter": {
        "label": "OpenRouter",
        "base_url": "https://openrouter.ai/api/v1",
        "default_model": "meta-llama/llama-3.3-70b-instruct:free",
    },
    "groq": {
        "label": "Groq",
        "base_url": "https://api.groq.com/openai/v1",
        "default_model": "llama-3.3-70b-versatile",
    },
    "custom": {
        "label": "Custom OpenAI-Compatible",
        "base_url": "",
        "default_model": "",
    },
}

PERSONA_PROMPTS = {
    "classic": "Speak concisely as a clever, calm text-adventure explorer.",
    "knight": "Speak like a dramatic medieval knight (brief, 1 sentence max, noble flair).",
    "intern": "Speak like a slightly nervous intern on their first dungeon shift (brief, 1 sentence max).",
    "speedrunner": "Speak like a sarcastic speedrunner chasing a world record (brief, 1 sentence max).",
}

# In-memory only: cloud credentials never leave RAM or touch disk
_session_cloud: dict[str, str] = {
    "provider": "openai",
    "base_url": "",
    "model": "",
    "api_key": "",
}


async def _probe_provider(client: httpx.AsyncClient, spec: dict[str, Any]) -> dict[str, Any]:
    t0 = time.perf_counter()
    try:
        resp = await client.get(spec["probe_url"])
        latency_ms = round((time.perf_counter() - t0) * 1000)
        if resp.status_code != 200:
            return {**spec, "online": False, "models": [], "latency_ms": latency_ms, "error": f"HTTP {resp.status_code}"}
        data = resp.json()
        if spec["kind"] == "ollama":
            models = [m.get("name", "") for m in data.get("models", []) if m.get("name")]
        else:
            models = [m.get("id", "") for m in data.get("data", []) if m.get("id")]
        return {**spec, "online": True, "models": models, "latency_ms": latency_ms}
    except Exception as exc:
        return {**spec, "online": False, "models": [], "latency_ms": None, "error": type(exc).__name__}


async def _discover_local(custom_url: Optional[str] = None) -> list[dict[str, Any]]:
    specs = list(LOCAL_PROVIDERS)
    if custom_url:
        cleaned = custom_url.rstrip("/")
        specs.append(
            {
                "id": "custom_local",
                "label": f"Custom Local",
                "kind": "openai",
                "base_url": cleaned,
                "probe_url": f"{cleaned}/v1/models",
                "port": None,
            }
        )
    async with httpx.AsyncClient(timeout=0.55) as client:
        return await asyncio.gather(*(_probe_provider(client, s) for s in specs))


# ---------------------------------------------------------------------------
# LLM Calling Helpers (wraps agent.py for Ollama)
# ---------------------------------------------------------------------------

def _extract_json(text: str) -> dict[str, Any]:
    text = text.strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", text, re.DOTALL)
        if match:
            return json.loads(match.group(0))
        raise


def _persona_system_prompt(persona: str, hint: Optional[str] = None) -> str:
    flavor = PERSONA_PROMPTS.get(persona, PERSONA_PROMPTS["classic"])
    hint_line = f'\nHuman co-op hint for this turn: "{hint}". Consider it if helpful.' if hint else ""
    return (
        f"{ollama_agent.SYSTEM_PROMPT.strip()}\n\n"
        f"Persona flavor for the 'reason' field ONLY: {flavor}{hint_line}"
    )


def _call_openai_compat(
    base_url: str,
    model_name: str,
    world_slice: dict[str, Any],
    api_key: str,
    persona: str,
    hint: Optional[str],
) -> dict[str, Any]:
    url = base_url.rstrip("/")
    if not url.endswith("/v1") and "/openai" not in url:
        url = f"{url}/v1"
    endpoint = f"{url}/chat/completions"
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    payload = {
        "model": model_name,
        "messages": [
            {"role": "system", "content": _persona_system_prompt(persona, hint)},
            {"role": "user", "content": ollama_agent._build_user_prompt(world_slice)},
        ],
        "temperature": 0.2,
    }
    with httpx.Client(timeout=120.0) as client:
        resp = client.post(endpoint, json=payload, headers=headers)
        resp.raise_for_status()
        content = resp.json()["choices"][0]["message"]["content"]

    try:
        parsed = _extract_json(content)
        action = str(parsed.get("action", "")).strip()
        if action not in world_slice["allowed_actions"]:
            raise ValueError(f"Action {action!r} not in allowed_actions")
        return {
            "action": action,
            "reason": str(parsed.get("reason", "")),
            "raw_model_output": content,
            "fallback": False,
        }
    except Exception as exc:
        return {
            "action": world_slice["allowed_actions"][0],
            "reason": f"[fallback: {exc}]",
            "raw_model_output": content,
            "fallback": True,
        }


def _mock_reason(action: str, persona: str) -> str:
    lines = {
        "classic": {
            "go north": "Heading north to map the central hallway.",
            "go west": "An unexplored room lies west — checking for the key.",
            "take key": "Found the key! Stashing it in my satchel.",
            "go east": "Moving east toward the next chamber.",
            "unlock door": "Turning the golden key to unlatch the treasure door!",
            "take treasure": "The treasure is mine — quest complete!",
        },
        "knight": {
            "go north": "Forth into the Hallway, my lantern held high!",
            "go west": "A locked gate bars the east; I shall scout the western keep!",
            "take key": "By the crown, a golden key! Fortune smiles upon us.",
            "go east": "Onward eastward, steel and courage ready!",
            "unlock door": "Yield, cursed lock! The key obeys my hand!",
            "take treasure": "Victory is won! The treasure gleams in triumph!",
        },
        "intern": {
            "go north": "Okay, just going north... hope nothing jumps out.",
            "go west": "Uh oh, locked door east! Let me peek west for a key first.",
            "take key": "Grabbed the key! Putting it somewhere I won't lose it.",
            "go east": "Heading back east... deep breaths.",
            "unlock door": "Trying the key... please work, please work!",
            "take treasure": "We actually got the treasure! Wait, did I pass?",
        },
        "speedrunner": {
            "go north": "Skipping the entrance cutscene. Going north.",
            "go west": "East is locked — suboptimal, grabbing key west.",
            "take key": "Key acquired. Clean split.",
            "go east": "Back east, zero wasted inputs.",
            "unlock door": "Door skip denied, unlocking normally.",
            "take treasure": "Treasure grabbed. GG, beat that split.",
        },
    }
    return lines.get(persona, lines["classic"]).get(action, f"Executing {action}.")


# ---------------------------------------------------------------------------
# Game Session State & Scoreboard
# ---------------------------------------------------------------------------

class GameSession:
    def __init__(self, provider: str = "mock", model: str = "Mock Agent", persona: str = "knight", max_steps: int = MAX_STEPS):
        self.id = str(uuid.uuid4())[:8]
        self.provider = provider
        self.model = model
        self.persona = persona
        self.max_steps = max_steps
        self.game = TextAdventureGame()
        self.wm = WorldModel(objective=OBJECTIVE, start_room="entrance")
        self.history: list[dict[str, Any]] = []
        self.step_count = 0
        self.fallbacks = 0
        self.assisted = False
        self.started_at = time.time()
        self.finished_at: Optional[float] = None
        self.last_reason = "Ready to explore! Press Play or Step to begin."
        self.last_action: Optional[str] = None
        self.last_response: Optional[str] = None

        # Reset mock_agent global step counter for deterministic fresh runs
        mock_agent._step_index["i"] = 0

        # Turn 0 seed (matches main.py)
        initial_text = self.game.look()
        obs = extract(initial_text)
        update(self.wm, prior_room=self.wm.current_room, action="look", obs=obs)
        self.last_response = initial_text

    def snapshot(self) -> dict[str, Any]:
        ws = copy.deepcopy(build_world_slice(self.wm))
        return {
            "session_id": self.id,
            "provider": self.provider,
            "model": self.model,
            "persona": self.persona,
            "step": self.step_count,
            "max_steps": self.max_steps,
            "won": self.wm.won,
            "failed": (not self.wm.won) and (self.step_count >= self.max_steps),
            "assisted": self.assisted,
            "fallbacks": self.fallbacks,
            "duration_s": round((self.finished_at or time.time()) - self.started_at, 2),
            "world_model": copy.deepcopy(self.wm.to_dict()),
            "world_slice": ws,
            "last_reason": self.last_reason,
            "last_action": self.last_action,
            "last_response": self.last_response,
            "history": copy.deepcopy(self.history),
        }


_active_session: GameSession = GameSession()
_scoreboard: list[dict[str, Any]] = [
    {
        "id": "baseline-mock",
        "model": "Mock Agent (Sample Log)",
        "provider": "mock",
        "steps": 7,
        "duration_s": 0.1,
        "fallbacks": 0,
        "assisted": False,
        "won": True,
        "timestamp": "Baseline",
    }
]


def _record_score_if_done(sess: GameSession) -> None:
    if not (sess.wm.won or sess.step_count >= sess.max_steps):
        return
    if sess.finished_at is not None:
        return
    sess.finished_at = time.time()
    _scoreboard.insert(
        0,
        {
            "id": sess.id,
            "model": sess.model,
            "provider": sess.provider,
            "steps": sess.step_count,
            "duration_s": round(sess.finished_at - sess.started_at, 2),
            "fallbacks": sess.fallbacks,
            "assisted": sess.assisted,
            "won": sess.wm.won,
            "timestamp": time.strftime("%H:%M:%S"),
        },
    )


# ---------------------------------------------------------------------------
# Request Models
# ---------------------------------------------------------------------------

class NewGameReq(BaseModel):
    provider: str = "mock"
    model: str = "Mock Agent"
    persona: str = "knight"
    max_steps: int = MAX_STEPS


class StepReq(BaseModel):
    hint: Optional[str] = None
    persona: Optional[str] = None
    provider: Optional[str] = None
    model: Optional[str] = None
    base_url: Optional[str] = None


class ActionReq(BaseModel):
    action: str = Field(..., min_length=1)


class CloudConfigReq(BaseModel):
    provider: str = "openai"
    base_url: str = ""
    model: str = ""
    api_key: str = ""


# ---------------------------------------------------------------------------
# API Routes
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health():
    return {"status": "ok", "active_session": _active_session.id}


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
        "cloud_active": {
            "provider": _session_cloud["provider"],
            "model": _session_cloud["model"],
            "base_url": _session_cloud["base_url"],
        },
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
    return {
        "configured": bool(_session_cloud["api_key"]),
        "provider": _session_cloud["provider"],
        "model": _session_cloud["model"],
        "base_url": _session_cloud["base_url"],
    }


@app.post("/api/cloud/clear")
def clear_cloud():
    _session_cloud["api_key"] = ""
    return {"configured": False}


@app.get("/api/game/state")
def get_game_state():
    return _active_session.snapshot()


@app.post("/api/game/new")
def new_game(req: NewGameReq):
    global _active_session
    _active_session = GameSession(
        provider=req.provider,
        model=req.model,
        persona=req.persona,
        max_steps=max(5, min(50, req.max_steps)),
    )
    return _active_session.snapshot()


@app.post("/api/game/step")
async def step_game(req: StepReq):
    sess = _active_session
    if sess.wm.won or sess.step_count >= sess.max_steps:
        return sess.snapshot()

    if req.persona:
        sess.persona = req.persona
    if req.provider:
        sess.provider = req.provider
    if req.model:
        sess.model = req.model

    hint = (req.hint or "").strip() or None
    if hint:
        sess.assisted = True

    world_slice = copy.deepcopy(build_world_slice(sess.wm))
    is_fallback = False

    if sess.provider == "mock":
        decision = mock_agent.decide_action(world_slice, None)
        decision["reason"] = _mock_reason(decision["action"], sess.persona)
        if hint:
            decision["reason"] = f'(Noted hint: "{hint}") {decision["reason"]}'
    elif sess.provider == "ollama":
        try:
            decision = await asyncio.to_thread(ollama_agent.decide_action, world_slice, sess.model)
            is_fallback = str(decision.get("reason", "")).startswith("[fallback:")
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Ollama call failed: {exc}")
    elif sess.provider == "cloud":
        if not _session_cloud["api_key"] or not _session_cloud["base_url"]:
            raise HTTPException(status_code=400, detail="Cloud API key is not configured for this session.")
        try:
            decision = await asyncio.to_thread(
                _call_openai_compat,
                _session_cloud["base_url"],
                sess.model or _session_cloud["model"],
                world_slice,
                _session_cloud["api_key"],
                sess.persona,
                hint,
            )
            is_fallback = bool(decision.get("fallback"))
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Cloud LLM call failed: {exc}")
    else:
        # Local OpenAI-compatible runtime (llama_app, llama_server, lm_studio, jan, vllm, custom_local)
        spec = next((p for p in LOCAL_PROVIDERS if p["id"] == sess.provider), None)
        base_url = (req.base_url or (spec["base_url"] if spec else "")).strip()
        if not base_url:
            raise HTTPException(status_code=400, detail=f"Unknown provider: {sess.provider}")
        try:
            decision = await asyncio.to_thread(
                _call_openai_compat,
                base_url,
                sess.model,
                world_slice,
                "",
                sess.persona,
                hint,
            )
            is_fallback = bool(decision.get("fallback"))
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Local provider ({sess.provider}) call failed: {exc}")

    if is_fallback:
        sess.fallbacks += 1

    action = decision["action"]
    prior_room = sess.wm.current_room
    prior_corrections_len = len(sess.wm.corrections)
    raw_response = sess.game.step(action)
    obs = extract(raw_response)
    merge_corrections = update(sess.wm, prior_room=prior_room, action=action, obs=obs)
    new_corrections = sess.wm.corrections[prior_corrections_len:] or merge_corrections

    if sess.wm.won or "won" in raw_response.lower():
        sess.wm.won = True

    sess.step_count += 1
    sess.last_action = action
    sess.last_reason = decision.get("reason", "")
    sess.last_response = raw_response
    sess.history.append(
        {
            "step": sess.step_count,
            "actor": "ai",
            "action": action,
            "reason": sess.last_reason,
            "game_response": raw_response,
            "corrections": list(new_corrections),
            "fallback": is_fallback,
            "hint": hint,
            "world_slice": world_slice,
            "world_model": copy.deepcopy(sess.wm.to_dict()),
        }
    )
    _record_score_if_done(sess)
    return sess.snapshot()


@app.post("/api/game/human-action")
def human_action(req: ActionReq):
    sess = _active_session
    if sess.wm.won or sess.step_count >= sess.max_steps:
        return sess.snapshot()

    action = req.action.strip().lower()
    world_slice = copy.deepcopy(build_world_slice(sess.wm))
    sess.assisted = True

    prior_room = sess.wm.current_room
    prior_corrections_len = len(sess.wm.corrections)
    raw_response = sess.game.step(action)
    obs = extract(raw_response)
    merge_corrections = update(sess.wm, prior_room=prior_room, action=action, obs=obs)
    new_corrections = sess.wm.corrections[prior_corrections_len:] or merge_corrections

    if sess.wm.won or "won" in raw_response.lower():
        sess.wm.won = True

    sess.step_count += 1
    sess.last_action = action
    sess.last_reason = f'Human takeover played "{action}"!'
    sess.last_response = raw_response
    sess.history.append(
        {
            "step": sess.step_count,
            "actor": "human",
            "action": action,
            "reason": sess.last_reason,
            "game_response": raw_response,
            "corrections": list(new_corrections),
            "fallback": False,
            "hint": None,
            "world_slice": world_slice,
            "world_model": copy.deepcopy(sess.wm.to_dict()),
        }
    )
    _record_score_if_done(sess)
    return sess.snapshot()


@app.get("/api/sample-replay")
def get_sample_replay():
    transcript_path = os.path.join("sample_logs", "transcript.jsonl")
    final_path = os.path.join("sample_logs", "world_model_final.json")
    steps = []
    if os.path.exists(transcript_path):
        with open(transcript_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line:
                    steps.append(json.loads(line))
    final_model = {}
    if os.path.exists(final_path):
        with open(final_path, "r", encoding="utf-8") as f:
            final_model = json.load(f)
    return {"steps": steps, "final_world_model": final_model}


@app.get("/api/scoreboard")
def get_scoreboard():
    return {"runs": _scoreboard}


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
