"""
games/mimic_relic_grid.py — Game #4: Mimic & Relic Grid (5x5 Vs. AI or Co-Op).

Carved 5×5 wooden tile grid hiding 6 Golden Relics and 4 sneaky Mimics with
numeric proximity clues and 1 safe pre-revealed starter tile.
  - Supports "vs_ai" (Head-to-Head) and "coop" (Shared Relic Hunt)
  - 3 Hearts so a single unlucky mimic doesn't end the round unfairly
  - Structured AI belief grid (safe / suspect / mimic / unknown) + corrections log
  - Strict spoiler hygiene: unflipped ground-truth kinds are NEVER exposed in
    /state or prompt-context while the round is active.
"""

from __future__ import annotations

import copy
import random
import time
from typing import Any, Optional

from .base import BaseGame, LLMCallback

COLS = ["A", "B", "C", "D", "E"]
SIZE = 5
TOTAL_RELICS = 6
TOTAL_MIMICS = 4
STARTING_HEARTS = 3


def _coord(r: int, c: int) -> str:
    return f"{COLS[c]}{r + 1}"


def _neighbors(r: int, c: int) -> list[tuple[int, int]]:
    out = []
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            if dr == 0 and dc == 0:
                continue
            nr, nc = r + dr, c + dc
            if 0 <= nr < SIZE and 0 <= nc < SIZE:
                out.append((nr, nc))
    return out


class MimicRelicGridGame(BaseGame):
    id = "mimic_relic_grid"
    title = "Mimic & Relic Grid"
    mode = "vs_ai_or_coop"
    badge = "Vs. AI / Co-Op"
    description = "5×5 carved wooden grid with Golden Relics, sneaky Mimics, proximity clues & live AI belief grid."

    def __init__(self) -> None:
        super().__init__()
        self.match_mode = "vs_ai"
        self.tiles: list[list[dict[str, Any]]] = []
        self.belief: dict[str, str] = {}
        self.human_relics = 0
        self.ai_relics = 0
        self.mimics_found = 0
        self.hearts_left = STARTING_HEARTS
        self.turn = "human"
        self.reset()

    def reset(
        self,
        provider: str = "mock",
        model: str = "Mock Agent",
        persona: str = "knight",
        max_steps: int = 30,
        match_mode: str = "vs_ai",
        **options: Any,
    ) -> dict[str, Any]:
        self.init_meta(provider=provider, model=model, persona=persona, max_steps=max_steps)
        self.match_mode = match_mode if match_mode in ("vs_ai", "coop") else "vs_ai"

        coords = [(r, c) for r in range(SIZE) for c in range(SIZE)]
        random.shuffle(coords)
        mimics = set(coords[:TOTAL_MIMICS])
        relics = set(coords[TOTAL_MIMICS : TOTAL_MIMICS + TOTAL_RELICS])

        self.tiles = []
        self.belief = {}
        for r in range(SIZE):
            row = []
            for c in range(SIZE):
                kind = "mimic" if (r, c) in mimics else ("relic" if (r, c) in relics else "empty")
                adj_mimics = sum(1 for nr, nc in _neighbors(r, c) if (nr, nc) in mimics)
                cid = _coord(r, c)
                row.append(
                    {
                        "id": cid,
                        "r": r,
                        "c": c,
                        "kind": kind,
                        "clue": adj_mimics,
                        "revealed": False,
                        "revealed_by": None,
                    }
                )
                self.belief[cid] = "unknown"
            self.tiles.append(row)

        self.human_relics = 0
        self.ai_relics = 0
        self.mimics_found = 0
        self.hearts_left = STARTING_HEARTS
        self.turn = "human"

        # Pre-reveal 1 guaranteed safe starter tile (preferring clue == 0 for immediate traction)
        safe_empties = [t for row in self.tiles for t in row if t["kind"] == "empty"]
        starter = min(safe_empties, key=lambda t: t["clue"]) if safe_empties else None
        if starter:
            starter["revealed"] = True
            starter["revealed_by"] = "starter"
            self.belief[starter["id"]] = "empty"
            self._update_beliefs(log_corrections=False)
            self.last_response = (
                f"Starter tile {starter['id']} revealed (clue: {starter['clue']} adjacent mimics). "
                "Find 6 Golden Relics before losing all 3 Hearts!"
            )
            self.last_reason = (
                f"Good news! {starter['id']} shows {starter['clue']} nearby mimics — let's use deduction!"
            )
        else:
            self.last_response = "6 Golden Relics and 4 sneaky Mimics are hidden in the grid."
            self.last_reason = "Flip any carved wooden tile to gather proximity clues!"

        return self.get_state()

    def _find_tile(self, cid: str) -> Optional[dict[str, Any]]:
        target = cid.strip().upper()
        for row in self.tiles:
            for t in row:
                if t["id"] == target:
                    return t
        return None

    def allowed_actions(self) -> list[str]:
        return [t["id"] for row in self.tiles for t in row if not t["revealed"]]

    def _update_beliefs(self, log_corrections: bool = True) -> None:
        # Iteratively propagate obvious safe/mimic constraints from revealed clues
        changed = True
        loops = 0
        while changed and loops < 4:
            changed = False
            loops += 1
            for row in self.tiles:
                for t in row:
                    if not t["revealed"] or t["kind"] == "mimic":
                        continue
                    nbs = [self.tiles[nr][nc] for nr, nc in _neighbors(t["r"], t["c"])]
                    unrev = [n for n in nbs if not n["revealed"]]
                    if not unrev:
                        continue
                    known_mimics = sum(
                        1
                        for n in nbs
                        if (n["revealed"] and n["kind"] == "mimic")
                        or (not n["revealed"] and self.belief[n["id"]] == "mimic")
                    )
                    needed = t["clue"] - known_mimics
                    if needed <= 0:
                        for n in unrev:
                            prior = self.belief[n["id"]]
                            if prior != "safe":
                                if log_corrections and prior in ("suspect", "mimic"):
                                    self.corrections.append(
                                        f"Tile {n['id']}: revised {prior} -> safe after {t['id']} clue={t['clue']}"
                                    )
                                self.belief[n["id"]] = "safe"
                                changed = True
                    elif needed >= len([n for n in unrev if self.belief[n["id"]] != "mimic"]):
                        unknown_unrev = [n for n in unrev if self.belief[n["id"]] != "mimic"]
                        if len(unknown_unrev) == needed:
                            for n in unknown_unrev:
                                prior = self.belief[n["id"]]
                                if prior != "mimic":
                                    if log_corrections and prior in ("safe", "suspect"):
                                        self.corrections.append(
                                            f"Tile {n['id']}: flagged {prior} -> mimic from {t['id']} clue={t['clue']}"
                                        )
                                    self.belief[n["id"]] = "mimic"
                                    changed = True
                    else:
                        for n in unrev:
                            if self.belief[n["id"]] == "unknown":
                                self.belief[n["id"]] = "suspect"
                                changed = True

    def get_world_slice(self) -> dict[str, Any]:
        # Strictly spoiler-free: only revealed clues & deduced beliefs
        revealed_clues = {
            t["id"]: t["clue"]
            for row in self.tiles
            for t in row
            if t["revealed"] and t["kind"] != "mimic"
        }
        allowed = self.allowed_actions()
        safe = [cid for cid in allowed if self.belief.get(cid) == "safe"]
        flagged_mimics = [cid for cid in allowed if self.belief.get(cid) == "mimic"]
        suspect = [cid for cid in allowed if self.belief.get(cid) == "suspect"]
        return {
            "mode": self.match_mode,
            "relics_left": TOTAL_RELICS - (self.human_relics + self.ai_relics),
            "mimics_left": TOTAL_MIMICS - self.mimics_found,
            "hearts_left": self.hearts_left,
            "human_relics": self.human_relics,
            "ai_relics": self.ai_relics,
            "revealed_clues": revealed_clues,
            "safe_candidates": safe[:10],
            "suspect_tiles": suspect[:8],
            "flagged_mimics": flagged_mimics,
            "allowed_actions": allowed,
        }

    def _flip_tile(self, cid: str, actor: str, reason: str) -> str:
        t = self._find_tile(cid)
        if not t or t["revealed"]:
            return f"Tile {cid} is unavailable."
        prior_belief = self.belief.get(t["id"], "unknown")
        t["revealed"] = True
        t["revealed_by"] = actor
        self.belief[t["id"]] = t["kind"]
        self.step_count += 1

        if t["kind"] == "relic":
            if actor == "human":
                self.human_relics += 1
            else:
                self.ai_relics += 1
            if prior_belief in ("suspect", "mimic"):
                self.corrections.append(f"Tile {t['id']}: revised {prior_belief} -> golden relic!")
            msg = f"{'You' if actor == 'human' else 'AI'} found a GOLDEN RELIC at {t['id']}! (clue: {t['clue']})"
        elif t["kind"] == "mimic":
            self.mimics_found += 1
            self.hearts_left = max(0, self.hearts_left - 1)
            self.corrections.append(f"Tile {t['id']}: confirmed MIMIC (was {prior_belief}). Heart lost!")
            msg = f"CHOMP! {t['id']} was a sneaky Terracotta Mimic! ({self.hearts_left} heart{'s' if self.hearts_left != 1 else ''} left)"
        else:
            if prior_belief in ("suspect", "mimic"):
                self.corrections.append(f"Tile {t['id']}: revised {prior_belief} -> safe (clue={t['clue']})")
            msg = f"Tile {t['id']} is safe ({t['clue']} adjacent mimic{'s' if t['clue'] != 1 else ''})."

        self._update_beliefs(log_corrections=True)

        total_found = self.human_relics + self.ai_relics
        if total_found >= TOTAL_RELICS:
            self.won = True
            if self.match_mode == "coop":
                msg += " Co-op Victory — all 6 Golden Relics recovered!"
            else:
                winner = "You win!" if self.human_relics > self.ai_relics else ("AI wins!" if self.ai_relics > self.human_relics else "It's a tie!")
                msg += f" All 6 relics found — {winner}"
        elif self.hearts_left <= 0:
            self.lost = True
            msg += " Out of hearts — the Mimics guard the vault!"

        self.last_action = f"flip {t['id']}"
        self.last_reason = reason
        self.last_response = msg
        self.turn = "ai" if actor == "human" else "human"
        self.history.append({"step": self.step_count, "actor": actor, "action": self.last_action, "reason": reason, "response": msg})
        self.mark_finished_if_done()
        return msg

    def step_human(self, payload: dict[str, Any]) -> dict[str, Any]:
        if self.won or self.lost:
            return self.get_state()
        cid = str(payload.get("tile", "")).strip().upper()
        self._flip_tile(cid, actor="human", reason=f"You flipped tile {cid}!")
        return self.get_state()

    def _risk_score(self, cid: str) -> float:
        t = self._find_tile(cid)
        if not t:
            return 1.0
        nbs = [self.tiles[nr][nc] for nr, nc in _neighbors(t["r"], t["c"])]
        scores = []
        for n in nbs:
            if n["revealed"] and n["kind"] != "mimic":
                unrev = [self.tiles[r2][c2] for r2, c2 in _neighbors(n["r"], n["c"]) if not self.tiles[r2][c2]["revealed"]]
                if unrev:
                    scores.append(n["clue"] / len(unrev))
        return max(scores) if scores else 0.16

    def mock_decide(self, world_slice: dict[str, Any], persona: str) -> dict[str, Any]:
        safe = world_slice.get("safe_candidates", [])
        allowed = world_slice.get("allowed_actions", [])
        flagged = set(world_slice.get("flagged_mimics", []))
        if safe:
            pick = safe[0]
            return {"action": pick, "reason": f"Proximity clues guarantee {pick} is safe — flipping it!", "fallback": False}
        non_mimic = [c for c in allowed if c not in flagged]
        pool = non_mimic or allowed
        best = min(pool, key=self._risk_score)
        return {"action": best, "reason": f"No guaranteed safe tile left; {best} looks lowest-risk!", "fallback": False}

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
            "You are playing Mimic & Relic Grid (5x5). Choose ONE unflipped tile coordinate from allowed_actions. "
            "Prefer safe_candidates and avoid flagged_mimics. "
            'Return ONLY JSON: {"action": "<TILE like C4>", "reason": "<short playful reason>"}'
        )
        dec = llm_call(system_prompt, ws, persona, hint)
        pick = str(dec.get("action", "")).strip().upper()
        if pick not in ws["allowed_actions"]:
            pick = ws["allowed_actions"][0]
            dec["fallback"] = True
        if dec.get("fallback"):
            self.fallbacks += 1
        self._flip_tile(pick, actor="ai", reason=str(dec.get("reason", f"Flipping {pick}!")))
        return self.get_state()

    def get_state(self) -> dict[str, Any]:
        reveal_all = self.won or self.lost
        public_tiles = []
        for row in self.tiles:
            for t in row:
                show = t["revealed"] or reveal_all
                public_tiles.append(
                    {
                        "id": t["id"],
                        "r": t["r"],
                        "c": t["c"],
                        "revealed": t["revealed"],
                        "revealed_by": t["revealed_by"],
                        "kind": t["kind"] if show else "hidden",
                        "clue": t["clue"] if t["revealed"] else None,
                        "belief": self.belief.get(t["id"], "unknown"),
                    }
                )
        return {
            "game_id": self.id,
            "session_id": self.session_id,
            "provider": self.provider,
            "model": self.model,
            "persona": self.persona,
            "match_mode": self.match_mode,
            "step": self.step_count,
            "max_steps": self.max_steps,
            "won": self.won,
            "failed": self.lost,
            "assisted": self.assisted,
            "fallbacks": self.fallbacks,
            "duration_s": round((self.finished_at or time.time()) - self.started_at, 2),
            "tiles": public_tiles,
            "human_relics": self.human_relics,
            "ai_relics": self.ai_relics,
            "total_relics": TOTAL_RELICS,
            "mimics_found": self.mimics_found,
            "total_mimics": TOTAL_MIMICS,
            "hearts_left": self.hearts_left,
            "turn": self.turn,
            "world_slice": self.get_world_slice(),
            "corrections": list(self.corrections),
            "last_reason": self.last_reason,
            "last_action": self.last_action,
            "last_response": self.last_response,
            "history": copy.deepcopy(self.history),
        }
