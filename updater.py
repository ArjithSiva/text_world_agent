"""
updater.py — after every action, this is what actually writes to the world
model. It (a) backfills the room-graph edge we just walked (the extractor
knows a direction was open, but only the updater — which also knows what
action was taken and what room we ended up in — can say where it leads),
and (b) delegates the belief-merge/contradiction-detection to WorldModel.
"""


def update(world_model, prior_room: str, action: str, obs: dict) -> list:
    """
    prior_room: room_id the agent was in *before* this action
    action:     the raw command string that was sent to the game
    obs:        the structured observation returned by extractor.extract()

    Returns the list of correction strings raised this turn (if any).
    """
    action = action.strip().lower()

    if obs.get("door_unlocked") and prior_room in world_model.rooms:
        for direction, info in world_model.rooms[prior_room]["exits"].items():
            if info.get("locked"):
                world_model.rooms[prior_room]["exits"][direction]["locked"] = False
                dest = info.get("to")
                if dest:
                    dkey = world_model._door_key(prior_room, dest)
                    world_model.doors[dkey] = {"locked": False}
                world_model.corrections.append(
                    f"Door {prior_room}/{direction}: corrected locked=True -> False after unlock action"
                )

    # If we successfully moved, we now know exactly which edge we walked.
    if action.startswith("go ") and obs.get("room_id") and obs["room_id"] != prior_room:
        direction = action[3:].strip()
        if prior_room in world_model.rooms:
            prior_exit = world_model.rooms[prior_room]["exits"].get(direction, {})
            prior_exit["to"] = obs["room_id"]
            world_model.rooms[prior_room]["exits"][direction] = prior_exit

    return world_model.apply_observation(obs)
