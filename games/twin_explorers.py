"""
games/twin_explorers.py — Game #2: Twin Explorers: Pressure-Plate Vault (True Co-Op).

A 6-room tabletop dungeon where:
  - Human plays the **Scout** (flips the West Pressure Plate to hold Vault Gate open & pings fogged rooms)
  - AI plays the **Locksmith** (collects the Golden Key, tracks gate beliefs, unlocks & enters the Grand Vault)
"""

from __future__ import annotations

import copy
import time
from typing import Any, Optional

from .base import BaseGame, LLMCallback

MAP_EDGES: dict[str, dict[str, str]] = {
    "foyer": {"north": "central_hall", "west": "plate_west"},
    "plate_west": {"east": "foyer"},
    "central_hall": {"south": "foyer", "west": "key_alcove", "east": "vault_gate"},
    "key_alcove": {"east": "central_hall"},
    "vault_gate": {"west": "central_hall", "east": "grand_vault"},
    "grand_vault": {"west": "vault_gate"},
}

ROOM_LABELS = {
    "foyer": "Foyer",
    "plate_west": "Plate Room West",
    "central_hall": "Central Hall",
    "key_alcove": "Key Alcove",
    "vault_gate": "Vault Gate",
    "grand_vault": "Grand Vault",
}


class TwinExplorersGame(BaseGame):
    id = "twin_explorers"
    title = "Twin Explorers: Pressure-Plate Vault"
    mode = "coop"
    badge = "True Co-Op"
    description = "Human Scout holds pressure plates & pings rooms while AI Locksmith grabs the key and unlocks the Vault."

    def __init__(self) -> None:
        super().__init__()
        self.scout_room = "foyer"
        self.locksmith_room = "foyer"
        self.discovered: set[str] = {"foyer"}
        self.plate_west_pressed = False
        self.has_key = False
        self.vault_unlocked = False
        self.believed_gate_open = False
        self.turn: str = "human"  # alternates or free co-op
        self.reset()

    def reset(
        self,
        provider: str = "mock",
        model: str = "Mock Agent",
        persona: str = "knight",
        max_steps: int = 30,
        **options: Any,
    ) -> dict[str, Any]:
        self.init_meta(provider=provider, model=model, persona=persona, max_steps=max_steps)
        self.scout_room = "foyer"
        self.locksmith_room = "foyer"
        self.discovered = {"foyer", "central_hall"}
        self.plate_west_pressed = False
        self.has_key = False
        self.vault_unlocked = False
        self.believed_gate_open = False
        self.turn = "human"
        self.last_reason = "Scout, head west to press the pressure plate while I scout the Key Alcove!"
        self.last_response = "Twin Explorers entered the Foyer. Vault Gate east requires BOTH the west plate held AND the golden key."
        return self.get_state()

    def _gate_open_actual(self) -> bool:
        return self.plate_west_pressed

    def allowed_actions(self) -> list[str]:
        acts: list[str] = []
        for d in MAP_EDGES[self.locksmith_room]:
            acts.append(f"go {d}")
        if self.locksmith_room == "key_alcove" and not self.has_key:
            acts.append("take key")
        if self.locksmith_room == "vault_gate" and self.has_key and not self.vault_unlocked:
            acts.append("unlock vault")
        acts.append("wait")
        return acts

    def scout_actions(self) -> list[str]:
        acts: list[str] = []
        for d in MAP_EDGES[self.scout_room]:
            acts.append(f"scout_go {d}")
        if self.scout_room == "plate_west":
            acts.append("toggle plate")
        acts.append("ping vault")
        return acts

    def get_world_slice(self) -> dict[str, Any]:
        return {
            "objective": "Teamwork! Scout presses plate_west to hold the gate open; Locksmith takes key from key_alcove, unlocks vault_gate, and enters grand_vault.",
            "scout_room": self.scout_room,
            "locksmith_room": self.locksmith_room,
            "plate_west_pressed": self.plate_west_pressed,
            "gate_open": self._gate_open_actual(),
            "locksmith_inventory": ["key"] if self.has_key else [],
            "vault_unlocked": self.vault_unlocked,
            "discovered_rooms": sorted(self.discovered),
            "allowed_actions": self.allowed_actions(),
        }

    def _reconcile_gate_belief(self, source: str) -> None:
        actual = self._gate_open_actual()
        if actual != self.believed_gate_open:
            self.corrections.append(
                f"Vault Gate: belief updated gate_open={self.believed_gate_open} -> {actual} ({source})"
            )
            self.believed_gate_open = actual

    def step_human(self, payload: dict[str, Any]) -> dict[str, Any]:
        if self.won or self.lost:
            return self.get_state()
        action = str(payload.get("action", "")).strip().lower()
        msg = ""
        if action.startswith("scout_go "):
            direction = action[9:].strip()
            dest = MAP_EDGES[self.scout_room].get(direction)
            if not dest:
                msg = f"Scout cannot go {direction} from {ROOM_LABELS[self.scout_room]}."
            elif dest == "grand_vault" and not self.vault_unlocked:
                msg = "Grand Vault is still locked — Locksmith needs the key!"
            else:
                if self.scout_room == "plate_west" and self.plate_west_pressed:
                    self.plate_west_pressed = False
                    self._reconcile_gate_belief("Scout stepped off plate")
                self.scout_room = dest
                self.discovered.add(dest)
                msg = f"Scout moved to {ROOM_LABELS[dest]}."
        elif action == "toggle plate" and self.scout_room == "plate_west":
            self.plate_west_pressed = not self.plate_west_pressed
            state_txt = "PRESSED — holding the Vault Gate open!" if self.plate_west_pressed else "released."
            msg = f"Scout toggled the West Pressure Plate: {state_txt}"
            self._reconcile_gate_belief("Scout toggled plate_west")
        elif action == "ping vault":
            self.discovered.add("vault_gate")
            self.discovered.add("key_alcove")
            self.discovered.add("grand_vault")
            msg = "Scout pinged ahead, revealing Key Alcove, Vault Gate, and Grand Vault!"
        else:
            msg = f"Scout action '{action}' noted."

        self.step_count += 1
        self.last_action = action
        self.last_response = msg
        self.turn = "ai"
        self.history.append({"step": self.step_count, "actor": "human", "action": action, "response": msg})
        self.mark_finished_if_done()
        return self.get_state()

    def mock_decide(self, world_slice: dict[str, Any], persona: str) -> dict[str, Any]:
        room = self.locksmith_room
        allowed = world_slice["allowed_actions"]
        if room == "foyer":
            return {"action": "go north", "reason": "Heading into Central Hall to look for the key.", "fallback": False}
        if room == "central_hall":
            if not self.has_key:
                return {"action": "go west", "reason": "No key yet — dashing to Key Alcove!", "fallback": False}
            return {"action": "go east", "reason": "I have the key! Moving to the Vault Gate.", "fallback": False}
        if room == "key_alcove":
            if not self.has_key and "take key" in allowed:
                return {"action": "take key", "reason": "Golden key secured!", "fallback": False}
            return {"action": "go east", "reason": "Returning to Central Hall with the key.", "fallback": False}
        if room == "vault_gate":
            if self.has_key and not self.vault_unlocked:
                if self.plate_west_pressed:
                    return {"action": "unlock vault", "reason": "You're holding the west plate! Unlocking the Grand Vault!", "fallback": False}
                return {"action": "wait", "reason": "At the Vault Gate with the key — waiting for Scout to press the west plate!", "fallback": False}
            if self.vault_unlocked:
                return {"action": "go east", "reason": "Vault is open! Stepping inside the Grand Vault!", "fallback": False}
        return {"action": allowed[0], "reason": "Holding position for my Scout teammate.", "fallback": False}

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
        ws = self.get_world_slice()
        system_prompt = (
            "You are the AI Locksmith in a 2-player co-op dungeon. "
            "Your human teammate (Scout) controls the west pressure plate. "
            "Collect the key in key_alcove, go to vault_gate, unlock vault ONLY when plate_west_pressed is true, then enter grand_vault. "
            'Return JSON: {"action": "<one allowed_actions>", "reason": "<short playful reason>"}'
        )
        dec = llm_call(system_prompt, ws, persona, hint)
        action = str(dec.get("action", "")).strip()
        if action not in ws["allowed_actions"]:
            action = ws["allowed_actions"][0]
            dec["fallback"] = True
        if dec.get("fallback"):
            self.fallbacks += 1

        msg = ""
        if action.startswith("go "):
            direction = action[3:].strip()
            dest = MAP_EDGES[self.locksmith_room].get(direction)
            if dest == "grand_vault" and not self.vault_unlocked:
                msg = "The Grand Vault is still sealed! Unlock it first."
            elif dest:
                self.locksmith_room = dest
                self.discovered.add(dest)
                msg = f"Locksmith moved to {ROOM_LABELS[dest]}."
                if dest == "grand_vault":
                    self.won = True
                    msg = "Twin Explorers breached the Grand Vault together! Co-op Victory!"
        elif action == "take key" and self.locksmith_room == "key_alcove":
            self.has_key = True
            msg = "Locksmith picked up the Golden Key!"
        elif action == "unlock vault" and self.locksmith_room == "vault_gate":
            if not self.has_key:
                msg = "Need the Golden Key first!"
            elif not self.plate_west_pressed:
                msg = "Gate resists! Scout must hold the West Pressure Plate!"
            else:
                self.vault_unlocked = True
                self.corrections.append("Vault Gate: unlocked via Scout plate + Locksmith key!")
                msg = "CLICK! The Grand Vault unlatches! Step east to claim victory!"
        else:
            msg = "Locksmith pauses and checks the map."

        self.step_count += 1
        self.last_action = action
        self.last_reason = str(dec.get("reason", ""))
        self.last_response = msg
        self.turn = "human"
        self.history.append({"step": self.step_count, "actor": "ai", "action": action, "reason": self.last_reason, "response": msg})
        if not self.won and self.step_count >= self.max_steps:
            self.lost = True
        self.mark_finished_if_done()
        return self.get_state()

    def get_state(self) -> dict[str, Any]:
        return {
            "game_id": self.id,
            "session_id": self.session_id,
            "provider": self.provider,
            "model": self.model,
            "persona": self.persona,
            "step": self.step_count,
            "max_steps": self.max_steps,
            "won": self.won,
            "failed": self.lost,
            "assisted": self.assisted,
            "fallbacks": self.fallbacks,
            "duration_s": round((self.finished_at or time.time()) - self.started_at, 2),
            "scout_room": self.scout_room,
            "locksmith_room": self.locksmith_room,
            "discovered": sorted(self.discovered),
            "plate_west_pressed": self.plate_west_pressed,
            "gate_open": self._gate_open_actual(),
            "has_key": self.has_key,
            "vault_unlocked": self.vault_unlocked,
            "turn": self.turn,
            "scout_actions": self.scout_actions(),
            "world_slice": self.get_world_slice(),
            "corrections": list(self.corrections),
            "last_reason": self.last_reason,
            "last_action": self.last_action,
            "last_response": self.last_response,
            "history": copy.deepcopy(self.history),
        }
