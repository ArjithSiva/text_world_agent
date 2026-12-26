import { motion, AnimatePresence } from "motion/react";
import { KeyRound, Lock, LockOpen, Gem, HelpCircle, Sparkles, Compass } from "lucide-react";
import type { WorldModelData } from "../types";

interface DungeonMapProps {
  worldModel: WorldModelData;
  thought: string;
  actor?: "ai" | "human";
  won: boolean;
  lastAction: string | null;
}

const ROOM_META: Record<string, { label: string; col: number; row: number; style: string }> = {
  storage_room: { label: "Storage Room", col: 0, row: 0, style: "storage-room-tile" },
  hallway: { label: "Hallway", col: 1, row: 0, style: "stone-room" },
  treasure_room: { label: "Treasure Room", col: 2, row: 0, style: "stone-room" },
  entrance: { label: "Entrance", col: 1, row: 1, style: "stone-room" },
};

function ExplorerPawn({ actor }: { actor: "ai" | "human" }) {
  return (
    <motion.div
      layoutId="explorer-pawn"
      transition={{ type: "spring", stiffness: 320, damping: 24 }}
      className="relative z-20 flex flex-col items-center select-none"
      aria-label="Explorer Pawn"
    >
      <div
        className={`flex h-12 w-12 items-center justify-center rounded-full border-2 shadow-md ${
          actor === "human"
            ? "border-[#2c221a] bg-[#3b7a57] text-[#fbf6ec]"
            : "border-[#5c3d22] bg-[#d98a2b] text-[#2c221a]"
        }`}
      >
        <Compass className="h-6 w-6" strokeWidth={2.2} />
      </div>
      <div className="mt-[-4px] h-2 w-8 rounded-full bg-[#2c221a]/25 blur-[1px]" />
    </motion.div>
  );
}

export function DungeonMap({ worldModel, thought, actor = "ai", won, lastAction }: DungeonMapProps) {
  const rooms = worldModel.rooms || {};
  const currentRoom = worldModel.current_room || "entrance";
  const inventory = worldModel.inventory || [];

  const isDiscovered = (id: string) => Boolean(rooms[id]?.visited);
  const doorLocked = (() => {
    const hwEast = rooms["hallway"]?.exits?.["east"]?.locked;
    if (typeof hwEast === "boolean") return hwEast;
    const doorEntry = worldModel.doors?.["hallway|treasure_room"];
    if (doorEntry && typeof doorEntry.locked === "boolean") return doorEntry.locked;
    return true;
  })();

  const hasKey = inventory.includes("key");
  const hasTreasure = inventory.includes("treasure");

  const showKeyInStorage = isDiscovered("storage_room") && !hasKey;
  const showTreasureInRoom = isDiscovered("treasure_room") && !hasTreasure;

  const renderRoom = (roomId: string) => {
    const meta = ROOM_META[roomId];
    const discovered = isDiscovered(roomId);
    const isCurrent = currentRoom === roomId;

    return (
      <div key={roomId} className="relative flex flex-col items-center">
        {/* Thought bubble floats above active room */}
        <AnimatePresence mode="wait">
          {isCurrent && thought && (
            <motion.div
              key={thought}
              initial={{ opacity: 0, y: 8, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.94 }}
              transition={{ type: "spring", stiffness: 360, damping: 28 }}
              className="pointer-events-none absolute -top-20 z-30 w-60 max-w-[16rem] rounded-2xl border-[1.5px] border-[#cbb896] bg-[#fffcf5] px-3.5 py-2.5 text-center text-xs font-semibold leading-snug text-[#2c221a] shadow-lg sm:w-64"
            >
              {thought}
              <span className="absolute -bottom-2 left-1/2 h-3.5 w-3.5 -translate-x-1/2 rotate-45 border-r-[1.5px] border-b-[1.5px] border-[#cbb896] bg-[#fffcf5]" />
            </motion.div>
          )}
        </AnimatePresence>

        <motion.div
          initial={false}
          animate={{
            scale: isCurrent ? 1.02 : 1,
          }}
          transition={{ type: "spring", stiffness: 300, damping: 24 }}
          className={`relative flex h-32 w-full max-w-[180px] flex-col items-center justify-center rounded-2xl p-3 sm:h-36 ${
            discovered ? meta.style : "fog-room"
          } ${isCurrent ? "ring-4 ring-[#d98a2b]/45" : ""}`}
        >
          {/* Room subtle corner accents */}
          {discovered && roomId === "hallway" && (
            <span className="absolute top-2.5 left-2.5 h-2.5 w-2.5 rounded-full bg-[#d98a2b] shadow-[0_0_12px_4px_rgba(217,138,43,0.65)]" />
          )}

          {!discovered ? (
            <motion.div
              animate={{ opacity: [0.65, 1, 0.65] }}
              transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
              className="flex flex-col items-center gap-1.5 text-[#7d6a56]"
            >
              <HelpCircle className="h-9 w-9 text-[#a8823c]" strokeWidth={1.9} />
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#8a7661]">
                Fog of War
              </span>
            </motion.div>
          ) : (
            <div className="relative flex flex-col items-center justify-center gap-1">
              {isCurrent && <ExplorerPawn actor={actor} />}

              {!isCurrent && showKeyInStorage && roomId === "storage_room" && (
                <motion.div
                  animate={{ y: [0, -4, 0], rotate: [-4, 4, -4] }}
                  transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
                  className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#fdf0d6] ring-2 ring-[#d98a2b]/60 shadow-[0_0_20px_rgba(217,138,43,0.45)]"
                >
                  <KeyRound className="h-7 w-7 text-[#b86d14]" />
                </motion.div>
              )}

              {isCurrent && showKeyInStorage && roomId === "storage_room" && (
                <div className="absolute -right-8 top-0 flex h-8 w-8 items-center justify-center rounded-lg bg-[#fdf0d6] ring-2 ring-[#d98a2b]/70 shadow">
                  <KeyRound className="h-4 w-4 text-[#b86d14]" />
                </div>
              )}

              {showTreasureInRoom && roomId === "treasure_room" && (
                <motion.div
                  animate={{ scale: [1, 1.08, 1] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#fdf0d6] ring-2 ring-[#d98a2b] shadow-[0_0_22px_rgba(217,138,43,0.55)]"
                >
                  <Gem className="h-6 w-6 text-[#c97a16]" />
                </motion.div>
              )}

              {isCurrent && won && (
                <motion.div
                  initial={{ scale: 0, rotate: -20 }}
                  animate={{ scale: 1, rotate: 0 }}
                  className="absolute -right-9 -top-2 flex h-9 w-9 items-center justify-center rounded-full bg-[#3b7a57] text-[#fbf6ec] shadow-md"
                >
                  <Sparkles className="h-4 w-4" />
                </motion.div>
              )}

              {!isCurrent &&
                !(showKeyInStorage && roomId === "storage_room") &&
                !(showTreasureInRoom && roomId === "treasure_room") && (
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#755b43]/70">
                    Visited
                  </span>
                )}
            </div>
          )}
        </motion.div>

        <span className="mt-2 font-display text-sm font-bold tracking-tight text-[#3c2f23]">
          {meta.label}
        </span>
      </div>
    );
  };

  return (
    <div className="map-board relative overflow-hidden rounded-2xl px-4 pb-6 pt-24 sm:px-8 sm:pb-8 sm:pt-28">
      {/* Decorative brass corner studs */}
      <span className="absolute top-3 left-3 h-2.5 w-2.5 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22]" />
      <span className="absolute top-3 right-3 h-2.5 w-2.5 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22]" />
      <span className="absolute bottom-3 left-3 h-2.5 w-2.5 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22]" />
      <span className="absolute bottom-3 right-3 h-2.5 w-2.5 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22]" />

      {/* Victory banner */}
      <AnimatePresence>
        {won && (
          <motion.div
            initial={{ opacity: 0, y: -14, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute top-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border-2 border-[#d98a2b] bg-[#3b7a57] px-5 py-1.5 text-sm font-extrabold text-[#fbf6ec] shadow-lg"
          >
            <Sparkles className="h-4 w-4 text-[#ffd97d]" />
            Treasure Claimed! Quest Complete!
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top row: Storage Room -- Hallway --[door]-- Treasure Room */}
      <div className="relative mx-auto grid max-w-3xl grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-0">
        {renderRoom("storage_room")}

        {/* West corridor */}
        <div className="flex h-6 w-8 items-center justify-center sm:w-14">
          <div className="h-3.5 w-full border-y-2 border-[#755b43] bg-[#e9dcc2]" />
        </div>

        {renderRoom("hallway")}

        {/* East corridor with lock/unlock gate */}
        <div className="relative flex h-6 w-10 items-center justify-center sm:w-16">
          <div className="h-3.5 w-full border-y-2 border-[#755b43] bg-[#e9dcc2]" />
          <motion.div
            key={doorLocked ? "locked" : "unlocked"}
            initial={{ scale: 0.75, rotate: -10 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 18 }}
            title={doorLocked ? "Locked Door" : "Door Unlocked!"}
            className={`absolute flex h-10 w-10 items-center justify-center rounded-xl border-2 shadow-md ${
              doorLocked
                ? "border-[#5c2317] bg-[#c84b31] text-[#fbf6ec]"
                : "border-[#235238] bg-[#3b7a57] text-[#fbf6ec]"
            }`}
          >
            {doorLocked ? <Lock className="h-4.5 w-4.5" /> : <LockOpen className="h-4.5 w-4.5" />}
          </motion.div>
        </div>

        {renderRoom("treasure_room")}
      </div>

      {/* Vertical connector Entrance <-> Hallway */}
      <div className="mx-auto grid max-w-3xl grid-cols-[1fr_auto_1fr_auto_1fr] items-center">
        <div />
        <div />
        <div className="flex h-10 justify-center">
          <div className="h-full w-4 border-x-2 border-[#755b43] bg-[#e9dcc2] relative">
            <span className="absolute left-1/2 top-1/2 h-6 -translate-x-1/2 -translate-y-1/2 border-l-2 border-dashed border-[#8c6239]/70" />
          </div>
        </div>
        <div />
        <div />
      </div>

      {/* Bottom row: Entrance */}
      <div className="mx-auto grid max-w-3xl grid-cols-[1fr_auto_1fr_auto_1fr] items-center">
        <div />
        <div />
        {renderRoom("entrance")}
        <div />
        <div />
      </div>

      {/* Subtle last action chip */}
      {lastAction && (
        <div className="mt-4 flex justify-center">
          <span className="rounded-full border border-[#d9c9ac] bg-[#fbf6ec]/90 px-3 py-1 text-xs font-bold text-[#6c5b4c] shadow-sm">
            Last move:{" "}
            <span className="font-mono-code text-[#2c221a]">{lastAction}</span>
          </span>
        </div>
      )}
    </div>
  );
}
