"""
mock_agent.py — a deterministic, non-LLM stand-in for agent.py.

Use this (`python main.py --mock`) to sanity-check the game / extractor /
world model / updater / query pipeline end-to-end without needing Ollama
running at all. It solves the same fixed map main.py's game.py builds, in
the same interface shape agent.decide_action() returns, so main.py doesn't
need to know or care which one it's calling.
"""

_SCRIPT = [
    "go north",
    "go west",
    "take key",
    "go east",
    "unlock door",
    "go east",
    "take treasure",
]

_step_index = {"i": 0}


def decide_action(world_slice: dict, model_name: str = None) -> dict:
    i = _step_index["i"]
    if i < len(_SCRIPT):
        action = _SCRIPT[i]
    else:
        action = "look"
    _step_index["i"] += 1

    if action not in world_slice["allowed_actions"]:
        # Shouldn't happen on the fixed map, but fail safe rather than crash.
        action = world_slice["allowed_actions"][0]

    return {"action": action, "reason": "[scripted mock agent]", "raw_model_output": ""}
