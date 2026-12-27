import { motion, AnimatePresence } from "motion/react";
import { KeyRound, Lock, LockOpen, Gem, HelpCircle, Sparkles, Compass, MessageSquareQuote } from "lucide-react";
import type { WorldModelData } from "../types";

interface DungeonMapProps {
  worldModel: WorldModelData;
  thought: string;
  actor?: "ai" | "human";
  won: boolean;
  lastAction: string | null;
}

const ROOM_META: Record<string, { label: string; style: string }> = {
  storage_room: { label: "Storage Room", style: "storage-room-tile" },
  hallway: { label: "Hallway", style: "stone-room" },
  treasure_room: { label: "Treasure Room", style: "stone-room" },
  entrance: { label: "Entrance", style: "stone-room" },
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
        className={`flex h-9 w-9 items-center justify-center rounded-full border-2 shadow-md sm:h-12 sm:w-12 ${
          actor === "human"
            ? "border-[#2c221a] bg-[#3b7a57] text-[#fbf6ec]"
            : "border-[#5c3d22] bg-[#d98a2b] text-[#2c221a]"
        }`}
      >
        <Compass className="h-5 w-5 sm:h-6 sm:w-6" strokeWidth={2.2} />
      </div>
      <div className="mt-[-3px] h-1.5 w-6 rounded-full bg-[#2c221a]/25 blur-[1px] sm:mt-[-4px] sm:h-2 sm:w-8" />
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
      <div key={roomId} className="flex min-w-0 flex-col items-center">
        <motion.div
          initial={false}
          animate={{
            scale: isCurrent ? 1.02 : 1,
          }}
          transition={{ type: "spring", stiffness: 300, damping: 24 }}
          className={`relative flex aspect-square w-full max-w-[168px] flex-col items-center justify-center rounded-xl p-1.5 sm:aspect-auto sm:h-36 sm:rounded-2xl sm:p-3 ${
            discovered ? meta.style : "fog-room"
          } ${isCurrent ? "ring-3 ring-[#d98a2b]/50 sm:ring-4" : ""}`}
        >
          {/* Room subtle corner accents */}
          {discovered && roomId === "hallway" && (
            <span className="absolute top-1.5 left-1.5 h-2 w-2 rounded-full bg-[#d98a2b] shadow-[0_0_10px_3px_rgba(217,138,43,0.65)] sm:top-2.5 sm:left-2.5 sm:h-2.5 sm:w-2.5" />
          )}

          {!discovered ? (
            <motion.div
              animate={{ opacity: [0.65, 1, 0.65] }}
              transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
              className="flex flex-col items-center gap-1 text-center text-[#7d6a56]"
            >
              <HelpCircle className="h-6 w-6 text-[#a8823c] sm:h-9 sm:w-9" strokeWidth={1.9} />
              <span className="text-[9px] font-extrabold uppercase leading-tight tracking-wider text-[#8a7661] sm:text-[11px]">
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
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#fdf0d6] ring-2 ring-[#d98a2b]/60 shadow-[0_0_18px_rgba(217,138,43,0.45)] sm:h-12 sm:w-12"
                >
                  <KeyRound className="h-5 w-5 text-[#b86d14] sm:h-7 sm:w-7" />
                </motion.div>
              )}

              {isCurrent && showKeyInStorage && roomId === "storage_room" && (
                <div className="absolute -right-5 -top-1 flex h-6 w-6 items-center justify-center rounded-md bg-[#fdf0d6] ring-2 ring-[#d98a2b]/70 shadow sm:-right-8 sm:top-0 sm:h-8 sm:w-8 sm:rounded-lg">
                  <KeyRound className="h-3.5 w-3.5 text-[#b86d14] sm:h-4 sm:w-4" />
                </div>
              )}

              {showTreasureInRoom && roomId === "treasure_room" && (
                <motion.div
                  animate={{ scale: [1, 1.08, 1] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#fdf0d6] ring-2 ring-[#d98a2b] shadow-[0_0_20px_rgba(217,138,43,0.55)] sm:h-11 sm:w-11"
                >
                  <Gem className="h-5 w-5 text-[#c97a16] sm:h-6 sm:w-6" />
                </motion.div>
              )}

              {isCurrent && won && (
                <motion.div
                  initial={{ scale: 0, rotate: -20 }}
                  animate={{ scale: 1, rotate: 0 }}
                  className="absolute -right-5 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-[#3b7a57] text-[#fbf6ec] shadow-md sm:-right-9 sm:h-9 sm:w-9"
                >
                  <Sparkles className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </motion.div>
              )}

              {!isCurrent &&
                !(showKeyInStorage && roomId === "storage_room") &&
                !(showTreasureInRoom && roomId === "treasure_room") && (
                  <span className="text-[10px] font-bold uppercase tracking-wide text-[#755b43]/70 sm:text-[11px]">
                    Visited
                  </span>
                )}
            </div>
          )}
        </motion.div>

        <span className="mt-1.5 text-center font-display text-[11px] font-bold leading-tight tracking-tight text-[#3c2f23] sm:mt-2 sm:text-sm">
          {meta.label}
        </span>
      </div>
    );
  };

  return (
    <div className="map-board relative flex w-full max-w-full flex-col gap-4 overflow-hidden rounded-2xl px-3 py-5 sm:gap-5 sm:px-8 sm:py-7">
      {/* Decorative brass corner studs */}
      <span className="absolute top-2.5 left-2.5 h-2 w-2 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22] sm:top-3 sm:left-3 sm:h-2.5 sm:w-2.5" />
      <span className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22] sm:top-3 sm:right-3 sm:h-2.5 sm:w-2.5" />
      <span className="absolute bottom-2.5 left-2.5 h-2 w-2 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22] sm:bottom-3 sm:left-3 sm:h-2.5 sm:w-2.5" />
      <span className="absolute bottom-2.5 right-2.5 h-2 w-2 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22] sm:bottom-3 sm:right-3 sm:h-2.5 sm:w-2.5" />

      {/* Victory banner */}
      <AnimatePresence>
        {won && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            className="mx-auto flex items-center gap-2 rounded-full border-2 border-[#d98a2b] bg-[#3b7a57] px-4 py-1.5 text-xs font-extrabold text-[#fbf6ec] shadow-lg sm:text-sm"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-[#ffd97d]" />
            Treasure Claimed! Quest Complete!
          </motion.div>
        )}
      </AnimatePresence>

      {/* Docked AI Thought Bubble — never overlaps rooms, labels, or padlock */}
      <AnimatePresence mode="wait">
        {thought && (
          <motion.div
            key={thought}
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            className="mx-auto flex w-full max-w-xl items-start gap-2 rounded-2xl border-[1.5px] border-[#cbb896] bg-[#fffcf5] px-3.5 py-2.5 text-left text-xs font-semibold leading-snug text-[#2c221a] shadow-sm"
          >
            <MessageSquareQuote className="mt-0.5 h-4 w-4 shrink-0 text-[#d98a2b]" />
            <span className="min-w-0 break-words">{thought}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Map Grid */}
      <div className="mx-auto w-full max-w-3xl">
        {/* Top row: Storage Room -- Hallway --[door]-- Treasure Room */}
        <div className="grid grid-cols-[minmax(0,1fr)_20px_minmax(0,1fr)_36px_minmax(0,1fr)] items-start gap-0 sm:grid-cols-[minmax(0,1fr)_48px_minmax(0,1fr)_64px_minmax(0,1fr)]">
          {renderRoom("storage_room")}

          {/* West corridor aligned to room box vertical center */}
          <div className="flex aspect-square w-full items-center justify-center sm:aspect-auto sm:h-36">
            <div className="h-2.5 w-full border-y-2 border-[#755b43] bg-[#e9dcc2] sm:h-3.5" />
          </div>

          {renderRoom("hallway")}

          {/* East corridor with lock/unlock gate aligned to room box vertical center */}
          <div className="relative flex aspect-square w-full items-center justify-center sm:aspect-auto sm:h-36">
            <div className="h-2.5 w-full border-y-2 border-[#755b43] bg-[#e9dcc2] sm:h-3.5" />
            <motion.div
              key={doorLocked ? "locked" : "unlocked"}
              initial={{ scale: 0.75, rotate: -10 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 420, damping: 18 }}
              title={doorLocked ? "Locked Door" : "Door Unlocked!"}
              className={`absolute flex h-8 w-8 items-center justify-center rounded-lg border-2 shadow-md sm:h-10 sm:w-10 sm:rounded-xl ${
                doorLocked
                  ? "border-[#5c2317] bg-[#c84b31] text-[#fbf6ec]"
                  : "border-[#235238] bg-[#3b7a57] text-[#fbf6ec]"
              }`}
            >
              {doorLocked ? (
                <Lock className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
              ) : (
                <LockOpen className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
              )}
            </motion.div>
          </div>

          {renderRoom("treasure_room")}
        </div>

        {/* Vertical connector Entrance <-> Hallway */}
        <div className="grid grid-cols-[minmax(0,1fr)_20px_minmax(0,1fr)_36px_minmax(0,1fr)] items-center sm:grid-cols-[minmax(0,1fr)_48px_minmax(0,1fr)_64px_minmax(0,1fr)]">
          <div />
          <div />
          <div className="flex h-7 justify-center sm:h-10">
            <div className="relative h-full w-3 border-x-2 border-[#755b43] bg-[#e9dcc2] sm:w-4">
              <span className="absolute left-1/2 top-1/2 h-4 -translate-x-1/2 -translate-y-1/2 border-l-2 border-dashed border-[#8c6239]/70 sm:h-6" />
            </div>
          </div>
          <div />
          <div />
        </div>

        {/* Bottom row: Entrance */}
        <div className="grid grid-cols-[minmax(0,1fr)_20px_minmax(0,1fr)_36px_minmax(0,1fr)] items-start sm:grid-cols-[minmax(0,1fr)_48px_minmax(0,1fr)_64px_minmax(0,1fr)]">
          <div />
          <div />
          {renderRoom("entrance")}
          <div />
          <div />
        </div>
      </div>

      {/* Subtle last action chip */}
      {lastAction && (
        <div className="flex justify-center">
          <span className="rounded-full border border-[#d9c9ac] bg-[#fbf6ec]/90 px-3 py-1 text-[11px] font-bold text-[#6c5b4c] shadow-sm sm:text-xs">
            Last move:{" "}
            <span className="font-mono-code text-[#2c221a]">{lastAction}</span>
          </span>
        </div>
      )}
    </div>
  );
}
