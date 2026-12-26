"""
main.py — the Agent Loop (Deliverable D1).

    (objective + world slice) -> action -> game responds -> update -> repeat

No conversation history is ever sent to the model: each turn's prompt is
built fresh from the current world model via query.py. All persistence
lives in world_model.py.

Usage:
    python main.py                # uses the local Ollama model in config.py
    python main.py --mock         # scripted agent, no Ollama needed (pipeline test)
    python main.py --model gemma4:e4b --max-steps 15
"""

import argparse
import json
import os
import sys

from config import (
    OLLAMA_MODEL,
    MAX_STEPS,
    OBJECTIVE,
    LOG_DIR,
    WORLD_MODEL_SNAPSHOT,
    TRANSCRIPT_PATH,
)
from game import TextAdventureGame
from world_model import WorldModel
from extractor import extract
from updater import update
from query import build_world_slice


def run(model_name: str, max_steps: int, use_mock: bool):
    os.makedirs(LOG_DIR, exist_ok=True)

    game = TextAdventureGame()
    wm = WorldModel(objective=OBJECTIVE, start_room="entrance")

    if use_mock:
        import mock_agent as agent_module
    else:
        import agent as agent_module

    transcript = []

    # --- Turn 0: seed the world model by looking around (no LLM call needed) ---
    initial_text = game.look()
    obs = extract(initial_text)
    update(wm, prior_room=wm.current_room, action="look", obs=obs)
    print(f"[seed] {initial_text}")

    success = False
    for step in range(1, max_steps + 1):
        world_slice = build_world_slice(wm)
        decision = agent_module.decide_action(world_slice, model_name)
        action = decision["action"]

        prior_room = wm.current_room
        raw_response = game.step(action)
        obs = extract(raw_response)
        corrections = update(wm, prior_room=prior_room, action=action, obs=obs)

        print(f"[step {step}] action={action!r} -> {raw_response}")
        if corrections:
            for c in corrections:
                print(f"    [correction] {c}")

        transcript.append(
            {
                "step": step,
                "world_slice_given_to_agent": world_slice,
                "model_reason": decision.get("reason", ""),
                "action_taken": action,
                "game_response": raw_response,
                "corrections": corrections,
            }
        )

        if wm.won or "won" in raw_response.lower():
            wm.won = True
            success = True
            print(f"\nObjective complete in {step} steps.")
            break

    if not success:
        print(f"\nDid not reach the objective within {max_steps} steps.")

    wm.save(WORLD_MODEL_SNAPSHOT)
    with open(TRANSCRIPT_PATH, "w") as f:
        for row in transcript:
            f.write(json.dumps(row) + "\n")

    print(f"\nFinal world model  -> {WORLD_MODEL_SNAPSHOT}")
    print(f"Full step transcript -> {TRANSCRIPT_PATH}")
    return success


def main():
    parser = argparse.ArgumentParser(description="Text World Agent")
    parser.add_argument("--model", default=OLLAMA_MODEL, help="Ollama model name (must be in `ollama list`)")
    parser.add_argument("--max-steps", type=int, default=MAX_STEPS)
    parser.add_argument("--mock", action="store_true", help="Use the scripted mock agent instead of Ollama")
    args = parser.parse_args()

    success = run(args.model, args.max_steps, args.mock)
    sys.exit(0 if success else 1)


if __name__ == "__main__":
    main()
