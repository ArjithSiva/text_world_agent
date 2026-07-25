"""
extractor.py — turns the game's plain-text response into a structured
observation dict. This is the only place that knows about the text format;
everything downstream (world_model, query, agent) works with structured data.

Swap this file out if you point the pipeline at a different text-adventure
engine (TextWorld / Frotz / your own) — that's the intended extension point.
"""

import re

NAME_TO_ID = {
    "entrance": "entrance",
    "hallway": "hallway",
    "storage room": "storage_room",
    "treasure room": "treasure_room",
}

ID_LOOKUP_BY_LOWER_NAME = {k: v for k, v in NAME_TO_ID.items()}


def _room_id_from_name(name: str):
    return ID_LOOKUP_BY_LOWER_NAME.get(name.strip().lower())


def extract(raw_text: str) -> dict:
    """
    Parse one line of game output into an observation dict:

    {
        "room_id": str | None,
        "exits": {direction: {"to": room_id|None, "locked": bool|None}} | None,
        "objects": [str] | None,
        "inventory": [str] | None,
        "picked_up": [str] | None,
        "won": bool,
        "invalid_action": bool,
    }
    """
    obs = {
        "room_id": None,
        "exits": None,
        "objects": None,
        "inventory": None,
        "picked_up": None,
        "won": False,
        "invalid_action": False,
    }

    text = raw_text.strip()

    # "You are in the Hallway. Exits: south, east (locked door), west. You see: key."
    room_match = re.search(r"You are in the ([A-Za-z ]+?)\.\s*Exits: (.+?)\.\s*You see: (.+?)\.", text)
    if room_match:
        room_name, exits_raw, objects_raw = room_match.groups()
        room_id = _room_id_from_name(room_name)
        obs["room_id"] = room_id

        exits = {}
        if exits_raw.strip().lower() != "none":
            for chunk in exits_raw.split(","):
                chunk = chunk.strip()
                locked = "(locked door)" in chunk
                direction = chunk.replace("(locked door)", "").strip()
                # Room descriptions always fully disclose lock state, so this
                # is a confirmed True/False, never "unknown". We don't know
                # the destination room id purely from this line though — that
                # gets backfilled by updater.py right after a successful `go`
                # that reveals it.
                exits[direction] = {"to": None, "locked": locked}
        obs["exits"] = exits

        if objects_raw.strip().lower() == "nothing special":
            obs["objects"] = []
        else:
            obs["objects"] = [o.strip() for o in objects_raw.split(",")]

    # "You picked up the key."
    pickup_match = re.search(r"You picked up the ([a-z]+)\.", text)
    if pickup_match:
        obs["picked_up"] = [pickup_match.group(1)]

    # "You are carrying: key, torch." / "You are carrying nothing."
    inv_match = re.search(r"You are carrying: (.+?)\.", text)
    if inv_match:
        obs["inventory"] = [i.strip() for i in inv_match.group(1).split(",")]
    elif "You are carrying nothing." in text:
        obs["inventory"] = []

    if "won" in text.lower():
        obs["won"] = True

    # "You unlock the door with the key." — confirms a door in the CURRENT
    # room (whatever it was before this action) just became unlocked.
    obs["door_unlocked"] = "you unlock the door" in text.lower()

    if text.startswith("You can't") or "is locked" in text or "no locked door" in text or "There is no" in text:
        obs["invalid_action"] = True

    return obs
