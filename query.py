"""
query.py — the Query Layer. Before every action, extract only the slice of
the world model relevant right now and hand it to the agent.

The agent never sees the full world model — only this compact slice.
The slice includes exploration state so the agent can prefer unknown areas
and avoid getting stuck moving between already visited rooms.
"""


def build_world_slice(world_model) -> dict:
    room_id = world_model.current_room
    room = world_model.rooms.get(
        room_id,
        {"exits": {}, "objects": [], "visited": False}
    )

    known_exits = {}

    for direction, info in room["exits"].items():
        destination = info.get("to")

        known_exits[direction] = {
            "locked": info.get("locked", False),
            "leads_to_known_room": destination is not None,
            "visited": destination in world_model.rooms if destination else False,
        }

    allowed_actions = [
        "look",
        "inventory",
    ]

    # Movement actions
    for direction in known_exits:
        allowed_actions.append(f"go {direction}")

    # Object interaction actions
    for obj in room.get("objects", []):
        allowed_actions.append(f"take {obj}")

    # Unlock action if a locked door exists
    if any(
        exit_info.get("locked", False)
        for exit_info in known_exits.values()
    ):
        allowed_actions.append("unlock door")

    unexplored_exits = [
        direction
        for direction, info in known_exits.items()
        if not info["visited"] and not info["locked"]
    ]

    return {
        "objective": world_model.objective,

        "current_room": room_id,

        "objects_here": room.get("objects", []),

        "exits_here": known_exits,

        "unexplored_exits": unexplored_exits,

        "inventory": world_model.inventory,

        "rooms_discovered_so_far": len(world_model.rooms),

        "allowed_actions": allowed_actions,

        "won": world_model.won,
    }