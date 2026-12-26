"""
games/base.py — Abstract interface shared by all Tabletop AI Game Shelf games.
"""

from __future__ import annotations

import json
import re
import time
import uuid
from abc import ABC, abstractmethod
from typing import Any, Callable, Optional

LLMCallback = Callable[[str, dict[str, Any], str, Optional[str]], dict[str, Any]]


def extract_json_object(text: str) -> dict[str, Any]:
    text = text.strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", text, re.DOTALL)
        if match:
            return json.loads(match.group(0))
        raise


class BaseGame(ABC):
    id: str = ""
    title: str = ""
    mode: str = "coop"
    badge: str = "Co-Op"
    description: str = ""

    def __init__(self) -> None:
        self.session_id: str = str(uuid.uuid4())[:8]
        self.provider: str = "mock"
        self.model: str = "Mock Agent"
        self.persona: str = "knight"
        self.step_count: int = 0
        self.max_steps: int = 25
        self.fallbacks: int = 0
        self.assisted: bool = False
        self.won: bool = False
        self.lost: bool = False
        self.started_at: float = time.time()
        self.finished_at: Optional[float] = None
        self.last_reason: str = ""
        self.last_action: Optional[str] = None
        self.last_response: Optional[str] = None
        self.corrections: list[str] = []
        self.history: list[dict[str, Any]] = []

    def init_meta(
        self,
        provider: str = "mock",
        model: str = "Mock Agent",
        persona: str = "knight",
        max_steps: int = 25,
    ) -> None:
        self.session_id = str(uuid.uuid4())[:8]
        self.provider = provider
        self.model = model
        self.persona = persona
        self.max_steps = max(5, min(60, max_steps))
        self.step_count = 0
        self.fallbacks = 0
        self.assisted = False
        self.won = False
        self.lost = False
        self.started_at = time.time()
        self.finished_at = None
        self.last_reason = ""
        self.last_action = None
        self.last_response = None
        self.corrections = []
        self.history = []

    def mark_finished_if_done(self) -> None:
        if (self.won or self.lost or self.step_count >= self.max_steps) and self.finished_at is None:
            self.finished_at = time.time()

    def base_score_entry(self) -> Optional[dict[str, Any]]:
        if not (self.won or self.lost or self.step_count >= self.max_steps):
            return None
        return {
            "id": self.session_id,
            "game_id": self.id,
            "game_title": self.title,
            "model": self.model,
            "provider": self.provider,
            "steps": self.step_count,
            "duration_s": round((self.finished_at or time.time()) - self.started_at, 2),
            "fallbacks": self.fallbacks,
            "assisted": self.assisted,
            "won": self.won,
            "timestamp": time.strftime("%H:%M:%S"),
        }

    @abstractmethod
    def reset(self, **options: Any) -> dict[str, Any]: ...

    @abstractmethod
    def get_world_slice(self) -> dict[str, Any]: ...

    @abstractmethod
    def allowed_actions(self) -> list[str]: ...

    @abstractmethod
    def step_human(self, payload: dict[str, Any]) -> dict[str, Any]: ...

    @abstractmethod
    def step_ai(
        self,
        llm_call: LLMCallback,
        persona: str,
        hint: Optional[str] = None,
    ) -> dict[str, Any]: ...

    @abstractmethod
    def mock_decide(self, world_slice: dict[str, Any], persona: str) -> dict[str, Any]: ...

    @abstractmethod
    def get_state(self) -> dict[str, Any]: ...
