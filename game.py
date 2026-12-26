"""
game.py — a small, self-contained text-adventure environment.

This is intentionally NOT exposed to the agent as structured data. The agent
(and our pipeline) only ever sees the plain-text strings this class returns,
exactly like a real text adventure (TextWorld / Zork / Frotz). The Extractor
is responsible for turning that text back into structure.

Map:

    Storage Room --east--- Hallway ---east--> Treasure Room (locked)
                              |
                            south
                              |
                           Entrance

Objective (given to the agent, not to this class): find the key, unlock the
treasure room, take the treasure.
"""

DISPLAY_NAMES = {
    "entrance": "Entrance",
    "hallway": "Hallway",
    "storage_room": "Storage Room",
    "treasure_room": "Treasure Room",
}


class TextAdventureGame:
    def __init__(self):
        self.rooms = {
            "entrance": {"exits": {"north": "hallway"}, "objects": []},
            "hallway": {
                "exits": {"south": "entrance", "east": "treasure_room", "west": "storage_room"},
                "objects": [],
            },
            "storage_room": {"exits": {"east": "hallway"}, "objects": ["key"]},
            "treasure_room": {"exits": {"west": "hallway"}, "objects": ["treasure"]},
        }
        # locked doors, keyed by frozenset({room_a, room_b})
        self.locked_doors = {frozenset({"hallway", "treasure_room"}): True}
        self.current_room = "entrance"
        self.inventory = []
        self.won = False

    # ---- helpers -----------------------------------------------------
    def _door_locked(self, room_a, room_b):
        return self.locked_doors.get(frozenset({room_a, room_b}), False)

    def _describe_room(self):
        room = self.rooms[self.current_room]
        exit_strs = []
        for direction, dest in room["exits"].items():
            if self._door_locked(self.current_room, dest):
                exit_strs.append(f"{direction} (locked door)")
            else:
                exit_strs.append(direction)
        exits_text = ", ".join(exit_strs) if exit_strs else "none"

        objs = room["objects"]
        objs_text = ", ".join(objs) if objs else "nothing special"

        name = DISPLAY_NAMES[self.current_room]
        return f"You are in the {name}. Exits: {exits_text}. You see: {objs_text}."

    # ---- public API ----------------------------------------------------
    def look(self):
        return self._describe_room()

    def step(self, command: str) -> str:
        """Accepts a free-text command, returns a free-text response."""
        command = command.strip().lower()

        if command in ("look", "look around"):
            return self._describe_room()

        if command == "inventory" or command == "check inventory":
            if self.inventory:
                return f"You are carrying: {', '.join(self.inventory)}."
            return "You are carrying nothing."

        if command.startswith("go "):
            direction = command[3:].strip()
            room = self.rooms[self.current_room]
            if direction not in room["exits"]:
                return f"You can't go {direction} from here."
            dest = room["exits"][direction]
            if self._door_locked(self.current_room, dest):
                return f"The door to the {direction} is locked."
            self.current_room = dest
            return self._describe_room()

        if command.startswith("take "):
            obj = command[5:].strip()
            room = self.rooms[self.current_room]
            if obj in room["objects"]:
                room["objects"].remove(obj)
                self.inventory.append(obj)
                if obj == "treasure":
                    self.won = True
                    return "You picked up the treasure. You have won!"
                return f"You picked up the {obj}."
            return f"There is no {obj} here."

        if command in ("unlock door", "unlock the door"):
            room = self.rooms[self.current_room]
            # find an adjacent locked door
            for direction, dest in room["exits"].items():
                if self._door_locked(self.current_room, dest):
                    if "key" in self.inventory:
                        self.locked_doors[frozenset({self.current_room, dest})] = False
                        return "You unlock the door with the key."
                    return "The door is locked and you don't have a key."
            return "There is no locked door here."

        return "You can't do that."
