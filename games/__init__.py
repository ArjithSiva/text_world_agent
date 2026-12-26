"""
games/__init__.py — Registry of Tabletop AI Game Shelf games.
"""

from __future__ import annotations

from typing import Type

from .base import BaseGame
from .classic_dungeon import ClassicDungeonGame
from .parchment_spymaster import ParchmentSpymasterGame
from .twin_explorers import TwinExplorersGame

GAME_CLASSES: dict[str, Type[BaseGame]] = {
    ClassicDungeonGame.id: ClassicDungeonGame,
    TwinExplorersGame.id: TwinExplorersGame,
    ParchmentSpymasterGame.id: ParchmentSpymasterGame,
}


def list_games_meta() -> list[dict[str, str]]:
    return [
        {
            "id": cls.id,
            "title": cls.title,
            "mode": cls.mode,
            "badge": cls.badge,
            "description": cls.description,
        }
        for cls in GAME_CLASSES.values()
    ]


def create_game(game_id: str) -> BaseGame:
    cls = GAME_CLASSES.get(game_id)
    if cls is None:
        raise KeyError(f"Unknown game_id: {game_id}")
    return cls()
