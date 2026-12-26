"""
world_model.py — the structured, persistent store of everything the agent
believes about the world (rooms, exits, objects, door states, inventory).

The agent NEVER sees this whole object. query.py carves out a small "slice"
of it each turn. This module also implements state reconciliation: when a
new observation contradicts an existing belief (e.g. a door we thought was
locked is now known unlocked), we log the correction instead of silently
overwriting it, so behaviour is auditable.
"""

import json
import copy


class WorldModel:
    def __init__(self, objective: str, start_room: str = "entrance"):
        self.objective = objective
        self.current_room = start_room
        # rooms only exist in here once the agent has actually seen them
        self.rooms = {}
        self.doors = {}  # key: "roomA|roomB" (sorted) -> {"locked": bool}
        self.inventory = []
        self.won = False
        self.corrections = []  # audit log of belief changes (contradictions)
        self.turns = 0

    # ------------------------------------------------------------------
    @staticmethod
    def _door_key(room_a, room_b):
        return "|".join(sorted([room_a, room_b]))

    def _ensure_room(self, room_id):
        if room_id not in self.rooms:
            self.rooms[room_id] = {"exits": {}, "objects": [], "visited": False}

    # ------------------------------------------------------------------
    def apply_observation(self, obs: dict):
        """
        Merge a freshly-extracted observation into the persistent model.
        Returns a list of human-readable correction strings (may be empty).
        `obs` schema is produced by extractor.extract().
        """
        corrections = []
        self.turns += 1

        if obs.get("room_id"):
            room_id = obs["room_id"]
            self._ensure_room(room_id)
            self.current_room = room_id
            self.rooms[room_id]["visited"] = True

            if obs.get("exits") is not None:
                # exits: {direction: {"to": room_id_or_None, "locked": bool}}
                # Merge per-direction so a `to` we learned on an earlier visit
                # (backfilled by updater.py) is never wiped out by a later
                # revisit that only re-confirms the direction, not the edge.
                for direction, info in obs["exits"].items():
                    existing = self.rooms[room_id]["exits"].get(direction, {})
                    merged = dict(existing)

                    if info.get("to") is not None:
                        merged["to"] = info["to"]
                        self._ensure_room(info["to"])
                    merged.setdefault("to", None)

                    new_locked = info.get("locked")
                    prior_locked = existing.get("locked")
                    if new_locked is not None:
                        if prior_locked is not None and prior_locked != new_locked:
                            corrections.append(
                                f"Door {room_id}/{direction}: belief changed locked={prior_locked} -> {new_locked}"
                            )
                        merged["locked"] = new_locked
                    else:
                        merged.setdefault("locked", None)

                    self.rooms[room_id]["exits"][direction] = merged

                    dest = merged.get("to")
                    if dest and merged.get("locked") is not None:
                        dkey = self._door_key(room_id, dest)
                        self.doors[dkey] = {"locked": merged["locked"]}

            if obs.get("objects") is not None:
                prior_objects = set(self.rooms[room_id]["objects"])
                new_objects = set(obs["objects"])
                if prior_objects and prior_objects != new_objects:
                    corrections.append(
                        f"Room {room_id}: objects changed {sorted(prior_objects)} -> {sorted(new_objects)}"
                    )
                self.rooms[room_id]["objects"] = sorted(new_objects)

        if obs.get("inventory") is not None:
            if set(self.inventory) != set(obs["inventory"]):
                self.inventory = obs["inventory"]

        if obs.get("picked_up"):
            for item in obs["picked_up"]:
                if item not in self.inventory:
                    self.inventory.append(item)

        if obs.get("won"):
            self.won = True

        self.corrections.extend(corrections)
        return corrections

    # ------------------------------------------------------------------
    def to_dict(self):
        return {
            "objective": self.objective,
            "current_room": self.current_room,
            "rooms": self.rooms,
            "doors": self.doors,
            "inventory": self.inventory,
            "won": self.won,
            "turns": self.turns,
            "corrections": self.corrections,
        }

    def save(self, path: str):
        with open(path, "w") as f:
            json.dump(self.to_dict(), f, indent=2)

    def deepcopy(self):
        return copy.deepcopy(self)
