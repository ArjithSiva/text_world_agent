"""
games/classic_dungeon.py — Game #1 wrapping the untouched original CLI pipeline.
"""

from __future__ import annotations

import copy
from typing import Any, Optional

import mock_agent
from config import MAX_STEPS, OBJECTIVE
from extractor import extract
from game import TextAdventureGame
from query import build_world_slice
from updater import update
from world_model import WorldModel

from .base import BaseGame, LLMCallback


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


class ClassicDungeonGame(BaseGame):
    id = "classic_dungeon"
    title = "Classic Dungeon"
    mode = "solo_tagteam"
    badge = "Solo / Tag-Team"
    description = "The original 4-room CLI pipeline wrapped live with Fog of War, replay logs, and takeover controls."

    def __init__(self) -> None:
        super().__init__()
        self.game = TextAdventureGame()
        self.wm = WorldModel(objective=OBJECTIVE, start_room="entrance")
        self.reset()

    def reset(
        self,
        provider: str = "mock",
        model: str = "Mock Agent",
        persona: str = "knight",
        max_steps: int = MAX_STEPS,
        **options: Any,
    ) -> dict[str, Any]:
        self.init_meta(provider=provider, model=model, persona=persona, max_steps=max_steps)
        self.game = TextAdventureGame()
        self.wm = WorldModel(objective=OBJECTIVE, start_room="entrance")
        mock_agent._step_index["i"] = 0

        initial_text = self.game.look()
        obs = extract(initial_text)
        update(self.wm, prior_room=self.wm.current_room, action="look", obs=obs)
        self.last_reason = "Ready to explore! Press Play or Step to begin."
        self.last_response = initial_text
        return self.get_state()

    def get_world_slice(self) -> dict[str, Any]:
        return copy.deepcopy(build_world_slice(self.wm))

    def allowed_actions(self) -> list[str]:
        return list(build_world_slice(self.wm)["allowed_actions"])

    def mock_decide(self, world_slice: dict[str, Any], persona: str) -> dict[str, Any]:
        dec = mock_agent.decide_action(world_slice, None)
        dec["reason"] = _mock_reason(dec["action"], persona)
        dec["fallback"] = False
        return dec

    def _apply_action(
        self,
        action: str,
        actor: str,
        reason: str,
        is_fallback: bool = False,
        hint: Optional[str] = None,
    ) -> dict[str, Any]:
        world_slice = self.get_world_slice()
        prior_room = self.wm.current_room
        prior_corr_len = len(self.wm.corrections)
        raw_response = self.game.step(action)
        obs = extract(raw_response)
        merge_corr = update(self.wm, prior_room=prior_room, action=action, obs=obs)
        new_corr = self.wm.corrections[prior_corr_len:] or merge_corr

        if self.wm.won or "won" in raw_response.lower():
            self.wm.won = True
            self.won = True

        self.step_count += 1
        if is_fallback:
            self.fallbacks += 1
        self.last_action = action
        self.last_reason = reason
        self.last_response = raw_response
        self.corrections = list(self.wm.corrections)
        self.history.append(
            {
                "step": self.step_count,
                "actor": actor,
                "action": action,
                "reason": reason,
                "game_response": raw_response,
                "corrections": list(new_corr),
                "fallback": is_fallback,
                "hint": hint,
                "world_slice": world_slice,
                "world_model": copy.deepcopy(self.wm.to_dict()),
            }
        )
        if not self.won and self.step_count >= self.max_steps:
            self.lost = True
        self.mark_finished_if_done()
        return self.get_state()

    def step_human(self, payload: dict[str, Any]) -> dict[str, Any]:
        if self.won or self.lost:
            return self.get_state()
        action = str(payload.get("action", "")).strip().lower()
        if not action:
            return self.get_state()
        self.assisted = True
        return self._apply_action(action=action, actor="human", reason=f'Human takeover played "{action}"!')

    def step_ai(
        self,
        llm_call: LLMCallback,
        persona: str,
        hint: Optional[str] = None,
    ) -> dict[str, Any]:
        if self.won or self.lost:
            return self.get_state()
        self.persona = persona
        if hint:
            self.assisted = True
        world_slice = self.get_world_slice()
        system_prompt = (
            "You are an agent exploring a text-adventure world one room at a time. "
            "Choose ONLY from allowed_actions and prefer unexplored_exits. "
            'Return JSON: {"action": "<allowed>", "reason": "<short reason>"}'
        )
        dec = llm_call(system_prompt, world_slice, persona, hint)
        action = str(dec.get("action", "")).strip()
        if action not in world_slice["allowed_actions"]:
            action = world_slice["allowed_actions"][0]
            dec["fallback"] = True
        reason = str(dec.get("reason", ""))
        if hint and self.provider == "mock":
            reason = f'(Noted hint: "{hint}") {reason}'
        return self._apply_action(
            action=action,
            actor="ai",
            reason=reason,
            is_fallback=bool(dec.get("fallback")),
            hint=hint,
        )

    def get_state(self) -> dict[str, Any]:
        import time

        ws = self.get_world_slice()
        return {
            "game_id": self.id,
            "session_id": self.session_id,
            "provider": self.provider,
            "model": self.model,
            "persona": self.persona,
            "step": self.step_count,
            "max_steps": self.max_steps,
            "won": self.won,
            "failed": self.lost or ((not self.won) and (self.step_count >= self.max_steps)),
            "assisted": self.assisted,
            "fallbacks": self.fallbacks,
            "duration_s": round((self.finished_at or time.time()) - self.started_at, 2),
            "world_model": copy.deepcopy(self.wm.to_dict()),
            "world_slice": ws,
            "corrections": list(self.wm.corrections),
            "last_reason": self.last_reason,
            "last_action": self.last_action,
            "last_response": self.last_response,
            "history": copy.deepcopy(self.history),
        }
