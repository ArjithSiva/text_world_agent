"""
agent.py — the agent itself. This is a *pure function*:

    next_action = f(objective, current_world_slice)

It gets no conversation history — only whatever query.py handed it this
turn. All "memory" lives in the world model, not in the model's context.
Calls a local Ollama model over HTTP; nothing leaves the machine.
"""

import json
import re
import requests

from config import OLLAMA_MODEL, OLLAMA_URL, REQUEST_TIMEOUT

SYSTEM_PROMPT = """
You are an agent exploring a text-adventure world one room at a time.

Your objective is to complete the goal efficiently.

Rules:
- Only choose from the allowed_actions list.
- Prefer unexplored_exits whenever they are available.
- Avoid moving back and forth between already visited rooms.
- Do not choose "look" if an unexplored exit is available.
- If a locked door exists and you do not have the key, search unexplored areas first.
- Return ONLY a JSON object:

{
  "action": "<one allowed action>",
  "reason": "<short reason>"
}
"""


def _build_user_prompt(world_slice: dict) -> str:
    return (
        f"Objective: {world_slice['objective']}\n"
        f"World slice (JSON):\n{json.dumps(world_slice, indent=2)}\n\n"
        "Choose the single best next action."
    )


def _extract_json_object(text: str) -> dict:
    """Ollama with format='json' should already return clean JSON, but small
    local models sometimes wrap it in prose/backticks — this recovers from that."""
    text = text.strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", text, re.DOTALL)
        if match:
            return json.loads(match.group(0))
        raise


def decide_action(world_slice: dict, model_name: str = OLLAMA_MODEL) -> dict:
    """
    Returns {"action": str, "reason": str, "raw_model_output": str}.
    Falls back to the first allowed action if the model output can't be
    parsed, so a flaky local model never crashes the loop.
    """
    payload = {
    "model": model_name,
    "messages": [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": _build_user_prompt(world_slice)},
    ],
    "stream": False,
    "options": {"temperature": 0.2},
    "think": False
    }
    print(json.dumps(world_slice, indent=2))
    response = requests.post(OLLAMA_URL, json=payload, timeout=REQUEST_TIMEOUT)
    response.raise_for_status()
    raw_content = response.json()["message"]["content"]

    try:
        parsed = _extract_json_object(raw_content)
        action = parsed.get("action", "").strip()
        if action not in world_slice["allowed_actions"]:
            raise ValueError(f"Model chose an action outside allowed_actions: {action!r}")
        return {
            "action": action,
            "reason": parsed.get("reason", ""),
            "raw_model_output": raw_content,
        }
    except (json.JSONDecodeError, ValueError, KeyError) as e:
        fallback = world_slice["allowed_actions"][0]
        return {
            "action": fallback,
            "reason": f"[fallback: could not parse model output ({e})]",
            "raw_model_output": raw_content,
        }
