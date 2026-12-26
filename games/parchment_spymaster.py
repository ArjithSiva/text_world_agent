"""
games/parchment_spymaster.py — Game #3: Parchment Spymaster (4x4 Co-Op Word Deduction).

Supports Role Swap:
  - "human_spymaster": Human gives a 1-word clue + count; AI guesses cards one by one.
  - "ai_spymaster": AI gives a 1-word clue + count; Human clicks parchment word cards.
"""

from __future__ import annotations

import copy
import random
import time
from typing import Any, Optional

from .base import BaseGame, LLMCallback

WORD_POOL = [
    ("LANTERN", "light"),
    ("TORCH", "light"),
    ("EMBER", "fire"),
    ("CANDLE", "light"),
    ("KEY", "lock"),
    ("VAULT", "treasure"),
    ("CROWN", "treasure"),
    ("GOBLET", "treasure"),
    ("MAP", "travel"),
    ("COMPASS", "travel"),
    ("BRIDGE", "travel"),
    ("RIVER", "water"),
    ("STONE", "earth"),
    ("MOSS", "forest"),
    ("OWL", "forest"),
    ("RING", "treasure"),
]

CLUE_HINTS = {
    "light": ["LANTERN", "TORCH", "CANDLE", "EMBER"],
    "fire": ["EMBER", "TORCH", "LANTERN", "CANDLE"],
    "flame": ["EMBER", "TORCH", "CANDLE", "LANTERN"],
    "treasure": ["VAULT", "CROWN", "GOBLET", "RING", "KEY"],
    "gold": ["CROWN", "GOBLET", "RING", "VAULT", "KEY"],
    "royal": ["CROWN", "GOBLET", "RING"],
    "lock": ["KEY", "VAULT"],
    "travel": ["MAP", "COMPASS", "BRIDGE", "RIVER"],
    "journey": ["MAP", "COMPASS", "BRIDGE", "RIVER"],
    "forest": ["MOSS", "OWL", "STONE", "RIVER"],
    "nature": ["MOSS", "OWL", "RIVER", "STONE"],
    "dungeon": ["STONE", "KEY", "TORCH", "VAULT"],
    "water": ["RIVER", "BRIDGE", "MOSS"],
}


class ParchmentSpymasterGame(BaseGame):
    id = "parchment_spymaster"
    title = "Parchment Spymaster"
    mode = "coop"
    badge = "Co-Op Deduction"
    description = "4×4 fantasy word grid with wax seals and Role Swap — give clues or guess parchment cards together."

    def __init__(self) -> None:
        super().__init__()
        self.role = "human_spymaster"
        self.cards: list[dict[str, Any]] = []
        self.current_clue: Optional[dict[str, Any]] = None
        self.guesses_left = 0
        self.mistakes_left = 3
        self.reset()

    def reset(
        self,
        provider: str = "mock",
        model: str = "Mock Agent",
        persona: str = "knight",
        max_steps: int = 25,
        role: str = "human_spymaster",
        **options: Any,
    ) -> dict[str, Any]:
        self.init_meta(provider=provider, model=model, persona=persona, max_steps=max_steps)
        self.role = role if role in ("human_spymaster", "ai_spymaster") else "human_spymaster"
        words = list(WORD_POOL)
        random.shuffle(words)
        roles = (["team"] * 6) + (["neutral"] * 9) + (["trap"] * 1)
        random.shuffle(roles)
        self.cards = [
            {
                "word": w,
                "tag": tag,
                "kind": r,
                "revealed": False,
            }
            for (w, tag), r in zip(words, roles)
        ]
        self.current_clue = None
        self.guesses_left = 0
        self.mistakes_left = 3
        if self.role == "human_spymaster":
            self.last_reason = "You're the Spymaster! Give a 1-word clue + count so I can uncover our 6 forest-sealed cards."
            self.last_response = "Awaiting Spymaster clue."
        else:
            self.last_reason = "Click 'AI Give Clue' — I'll inspect our secret keycard and link the safest team words!"
            self.last_response = "AI is ready to give a clue."
        return self.get_state()

    def _team_remaining(self) -> list[dict[str, Any]]:
        return [c for c in self.cards if c["kind"] == "team" and not c["revealed"]]

    def _team_found(self) -> int:
        return sum(1 for c in self.cards if c["kind"] == "team" and c["revealed"])

    def allowed_actions(self) -> list[str]:
        return [c["word"] for c in self.cards if not c["revealed"]]

    def get_world_slice(self) -> dict[str, Any]:
        unrevealed = [c["word"] for c in self.cards if not c["revealed"]]
        if self.role == "ai_spymaster":
            return {
                "role": "ai_spymaster",
                "clue": self.current_clue,
                "team_words_left": [c["word"] for c in self._team_remaining()],
                "trap_word": next((c["word"] for c in self.cards if c["kind"] == "trap"), None),
                "unrevealed_words": unrevealed,
                "mistakes_left": self.mistakes_left,
            }
        return {
            "role": "ai_guesser",
            "clue": self.current_clue,
            "guesses_left": self.guesses_left,
            "unrevealed_words": unrevealed,
            "allowed_actions": unrevealed,
            "team_found": self._team_found(),
            "mistakes_left": self.mistakes_left,
        }

    def _reveal_word(self, word: str, actor: str, reason: str) -> str:
        card = next((c for c in self.cards if c["word"].upper() == word.upper()), None)
        if not card or card["revealed"]:
            return f"Card {word} is unavailable."
        card["revealed"] = True
        self.step_count += 1
        if self.guesses_left > 0:
            self.guesses_left -= 1

        if card["kind"] == "team":
            msg = f"Revealed {card['word']} — FOREST TEAM CARD! Wax seal stamped."
            if not self._team_remaining():
                self.won = True
                msg = f"Revealed {card['word']} — All 6 team cards found! Victory!"
        elif card["kind"] == "trap":
            self.lost = True
            self.corrections.append(f"Curse triggered! {card['word']} was the hidden Terracotta Curse card.")
            msg = f"Revealed {card['word']} — TERRACOTTA CURSE! Game over."
        else:
            self.mistakes_left -= 1
            self.guesses_left = 0
            self.corrections.append(f"Revised belief: {card['word']} was Neutral Bystander (not linked to clue).")
            msg = f"Revealed {card['word']} — Neutral Bystander."
            if self.mistakes_left <= 0:
                self.lost = True
                msg += " Out of mistakes!"

        self.last_action = f"flip {card['word']}"
        self.last_reason = reason
        self.last_response = msg
        self.history.append({"step": self.step_count, "actor": actor, "action": self.last_action, "reason": reason, "response": msg})
        self.mark_finished_if_done()
        return msg

    def step_human(self, payload: dict[str, Any]) -> dict[str, Any]:
        if self.won or self.lost:
            return self.get_state()
        if "clue" in payload and self.role == "human_spymaster":
            word = str(payload.get("clue", "")).strip().upper().split()[0] if str(payload.get("clue", "")).strip() else ""
            count = max(1, min(4, int(payload.get("count", 2) or 2)))
            if word:
                self.current_clue = {"word": word, "count": count, "by": "human"}
                self.guesses_left = count
                self.last_action = f"clue {word} {count}"
                self.last_response = f'Spymaster gave clue: "{word} · {count}".'
                self.last_reason = f'Hmm, "{word}" ({count})! Let me inspect the unrevealed parchment cards...'
                self.history.append({"step": self.step_count, "actor": "human", "action": self.last_action, "response": self.last_response})
        elif "word" in payload:
            self._reveal_word(str(payload["word"]), actor="human", reason=f"Human clicked {str(payload['word']).upper()}!")
        return self.get_state()

    def mock_decide(self, world_slice: dict[str, Any], persona: str) -> dict[str, Any]:
        if self.role == "ai_spymaster":
            remaining = self._team_remaining()
            if not remaining:
                return {"clue": "QUEST", "count": 1, "reason": "No cards left!", "fallback": False}
            tag = remaining[0]["tag"]
            matching = [c["word"] for c in remaining if c["tag"] == tag]
            clue = tag.upper()
            return {
                "clue": clue,
                "count": min(3, max(1, len(matching))),
                "reason": f'Linking {len(matching)} secret card(s) with "{clue}". Avoid the curse!',
                "fallback": False,
            }
        clue_word = (self.current_clue or {}).get("word", "").lower()
        unrevealed = world_slice.get("unrevealed_words", [])
        candidates = CLUE_HINTS.get(clue_word, [])
        pick = next((w for w in candidates if w in unrevealed), None)
        if not pick:
            pick = next((c["word"] for c in self.cards if not c["revealed"] and c["tag"] == clue_word), None)
        if not pick and unrevealed:
            pick = unrevealed[0]
        return {
            "action": pick,
            "reason": f'"{clue_word.upper() or "MYSTERY"}" feels closest to {pick} — flipping it!',
            "fallback": False,
        }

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

        if self.role == "ai_spymaster":
            system_prompt = (
                "You are the Spymaster in a 4x4 word-deduction game. "
                "Give a 1-word clue related to team_words_left while avoiding trap_word. "
                'Return JSON: {"clue": "WORD", "count": 2, "reason": "<short reason>"}'
            )
            dec = llm_call(system_prompt, ws, persona, hint)
            clue = str(dec.get("clue") or dec.get("action") or "QUEST").strip().upper().split()[0]
            count = max(1, min(3, int(dec.get("count", 2) or 2)))
            self.current_clue = {"word": clue, "count": count, "by": "ai"}
            self.guesses_left = count
            self.last_action = f"clue {clue} {count}"
            self.last_reason = str(dec.get("reason", f'Try "{clue}" for {count}!'))
            self.last_response = f'AI Spymaster gave clue: "{clue} · {count}". Click a card!'
            self.step_count += 1
            if dec.get("fallback"):
                self.fallbacks += 1
            self.history.append({"step": self.step_count, "actor": "ai", "action": self.last_action, "reason": self.last_reason, "response": self.last_response})
            return self.get_state()

        system_prompt = (
            "You are guessing parchment word cards in a 4x4 co-op deduction game from the Spymaster's clue. "
            "Choose ONLY ONE word from unrevealed_words. "
            'Return JSON: {"action": "<WORD>", "reason": "<short reason>"}'
        )
        dec = llm_call(system_prompt, ws, persona, hint)
        pick = str(dec.get("action", "")).strip().upper()
        if pick not in ws["unrevealed_words"]:
            pick = ws["unrevealed_words"][0]
            dec["fallback"] = True
        if dec.get("fallback"):
            self.fallbacks += 1
        self._reveal_word(pick, actor="ai", reason=str(dec.get("reason", f"Flipping {pick}!")))
        return self.get_state()

    def get_state(self) -> dict[str, Any]:
        visible_cards = []
        for c in self.cards:
            show_kind = c["revealed"] or self.role == "human_spymaster" or self.won or self.lost
            visible_cards.append(
                {
                    "word": c["word"],
                    "revealed": c["revealed"],
                    "kind": c["kind"] if show_kind else "hidden",
                }
            )
        # Redact secret keycard from visible /state world_slice while AI Spymaster round is active
        public_ws = self.get_world_slice()
        if self.role == "ai_spymaster" and not (self.won or self.lost):
            public_ws = {
                "role": "ai_spymaster",
                "clue": self.current_clue,
                "team_words_remaining_count": len(self._team_remaining()),
                "trap_hidden": True,
                "note": "hidden until round ends",
                "unrevealed_words": public_ws["unrevealed_words"],
                "mistakes_left": self.mistakes_left,
            }
        return {
            "game_id": self.id,
            "session_id": self.session_id,
            "provider": self.provider,
            "model": self.model,
            "persona": self.persona,
            "role": self.role,
            "step": self.step_count,
            "max_steps": self.max_steps,
            "won": self.won,
            "failed": self.lost,
            "assisted": self.assisted,
            "fallbacks": self.fallbacks,
            "duration_s": round((self.finished_at or time.time()) - self.started_at, 2),
            "cards": visible_cards,
            "current_clue": self.current_clue,
            "guesses_left": self.guesses_left,
            "team_found": self._team_found(),
            "team_total": 6,
            "mistakes_left": self.mistakes_left,
            "world_slice": public_ws,
            "corrections": list(self.corrections),
            "last_reason": self.last_reason,
            "last_action": self.last_action,
            "last_response": self.last_response,
            "history": copy.deepcopy(self.history),
        }
