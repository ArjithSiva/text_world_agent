import { motion, AnimatePresence } from "motion/react";
import {
  KeyRound,
  Lock,
  LockOpen,
  Gem,
  HelpCircle,
  Sparkles,
  User,
  Wrench,
  CircleDot,
} from "lucide-react";
import type { TwinState } from "../types";

interface TwinDungeonBoardProps {
  state: TwinState;
}

const ROOM_META: Record<string, { label: string; style: string }> = {
  plate_west: { label: "Plate Room West", style: "storage-room-tile" },
  foyer: { label: "Foyer", style: "stone-room" },
  key_alcove: { label: "Key Alcove", style: "storage-room-tile" },
  central_hall: { label: "Central Hall", style: "stone-room" },
  vault_gate: { label: "Vault Gate", style: "stone-room" },
  grand_vault: { label: "Grand Vault", style: "stone-room" },
};

function ScoutPawn() {
  return (
    <motion.div
      layoutId="twin-scout-pawn"
      transition={{ type: "spring", stiffness: 320, damping: 24 }}
      className="flex flex-col items-center"
      title="Scout (You)"
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#235238] bg-[#3b7a57] text-[#fbf6ec] shadow-md">
        <User className="h-5 w-5" />
      </div>
      <span className="mt-0.5 rounded bg-[#3b7a57] px-1.5 py-px text-[9px] font-extrabold text-[#fbf6ec]">
        YOU
      </span>
    </motion.div>
  );
}

function LocksmithPawn() {
  return (
    <motion.div
      layoutId="twin-locksmith-pawn"
      transition={{ type: "spring", stiffness: 320, damping: 24 }}
      className="flex flex-col items-center"
      title="Locksmith (AI)"
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#5c3d22] bg-[#d98a2b] text-[#2c221a] shadow-md">
        <Wrench className="h-4.5 w-4.5" />
      </div>
      <span className="mt-0.5 rounded bg-[#8c6239] px-1.5 py-px text-[9px] font-extrabold text-[#fbf6ec]">
        AI
      </span>
    </motion.div>
  );
}

export function TwinDungeonBoard({ state }: TwinDungeonBoardProps) {
  const discovered = new Set(state.discovered || []);

  const renderRoom = (id: string) => {
    const meta = ROOM_META[id];
    const isKnown = discovered.has(id);
    const hasScout = state.scout_room === id;
    const hasAI = state.locksmith_room === id;
    const showKey = id === "key_alcove" && !state.has_key && isKnown;
    const showPlate = id === "plate_west";
    const showGem = id === "grand_vault" && isKnown;
    const isBottomRow = id === "foyer" || id === "plate_west";

    return (
      <div key={id} className="relative flex flex-col items-center">
        {/* AI Thought Bubble floats above top row, or below bottom row to avoid covering Central Hall */}
        <AnimatePresence mode="wait">
          {hasAI && state.last_reason && (
            <motion.div
              key={state.last_reason}
              initial={{ opacity: 0, y: isBottomRow ? -6 : 8, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: isBottomRow ? 6 : -6, scale: 0.94 }}
              transition={{ type: "spring", stiffness: 360, damping: 28 }}
              className={`pointer-events-none absolute z-30 w-56 rounded-2xl border-[1.5px] border-[#cbb896] bg-[#fffcf5] px-3 py-2 text-center text-[11px] font-bold leading-snug text-[#2c221a] shadow-lg ${
                isBottomRow ? "-bottom-16" : "-top-20"
              }`}
            >
              {state.last_reason}
              <span
                className={`absolute left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 bg-[#fffcf5] ${
                  isBottomRow
                    ? "-top-2 border-l-[1.5px] border-t-[1.5px] border-[#cbb896]"
                    : "-bottom-2 border-r-[1.5px] border-b-[1.5px] border-[#cbb896]"
                }`}
              />
            </motion.div>
          )}
        </AnimatePresence>

        <div
          className={`relative flex h-28 w-full max-w-[168px] flex-col items-center justify-center rounded-2xl p-2 sm:h-32 ${
            isKnown ? meta.style : "fog-room"
          } ${hasAI ? "ring-4 ring-[#d98a2b]/45" : hasScout ? "ring-4 ring-[#3b7a57]/35" : ""}`}
        >
          {showPlate && (
            <span
              title={state.plate_west_pressed ? "Plate PRESSED — holding Vault Gate!" : "Pressure Plate"}
              className={`absolute top-2 right-2 flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold ${
                state.plate_west_pressed
                  ? "bg-[#3b7a57] text-[#fbf6ec] shadow-[0_0_12px_rgba(59,122,87,0.75)]"
                  : "bg-[#fbf6ec]/80 text-[#8c6239]"
              }`}
            >
              <CircleDot className="h-3 w-3" />
              {state.plate_west_pressed ? "ON" : "PLATE"}
            </span>
          )}

          {!isKnown ? (
            <motion.div
              animate={{ opacity: [0.6, 1, 0.6] }}
              transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
              className="flex flex-col items-center gap-1 text-[#8a7661]"
            >
              <HelpCircle className="h-8 w-8 text-[#a8823c]" />
              <span className="text-[10px] font-bold uppercase tracking-wider">Fog</span>
            </motion.div>
          ) : (
            <div className="flex items-center justify-center gap-2">
              {hasScout && <ScoutPawn />}
              {hasAI && <LocksmithPawn />}
              {showKey && (
                <motion.div
                  animate={{ y: [0, -3, 0] }}
                  transition={{ duration: 2, repeat: Infinity }}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#fdf0d6] ring-2 ring-[#d98a2b]/70"
                >
                  <KeyRound className="h-5 w-5 text-[#b86d14]" />
                </motion.div>
              )}
              {showGem && !hasAI && (
                <motion.div
                  animate={{ scale: [1, 1.08, 1] }}
                  transition={{ duration: 1.8, repeat: Infinity }}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#fdf0d6] ring-2 ring-[#d98a2b]"
                >
                  <Gem className="h-5 w-5 text-[#c97a16]" />
                </motion.div>
              )}
              {!hasScout && !hasAI && !showKey && !showGem && (
                <span className="text-[10px] font-bold uppercase tracking-wide text-[#755b43]/70">
                  Clear
                </span>
              )}
            </div>
          )}
        </div>

        <span className="mt-1.5 font-display text-xs font-bold text-[#3c2f23] sm:text-sm">
          {meta.label}
        </span>
      </div>
    );
  };

  return (
    <div className="map-board relative overflow-x-auto rounded-2xl px-3 pb-20 pt-24 sm:px-6 sm:pb-24 sm:pt-28">
      <span className="absolute top-3 left-3 h-2.5 w-2.5 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22]" />
      <span className="absolute top-3 right-3 h-2.5 w-2.5 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22]" />
      <span className="absolute bottom-3 left-3 h-2.5 w-2.5 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22]" />
      <span className="absolute bottom-3 right-3 h-2.5 w-2.5 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22]" />

      {/* Victory Banner */}
      <AnimatePresence>
        {state.won && (
          <motion.div
            initial={{ opacity: 0, y: -14, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className="absolute top-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border-2 border-[#d98a2b] bg-[#3b7a57] px-5 py-1.5 text-sm font-extrabold text-[#fbf6ec] shadow-lg"
          >
            <Sparkles className="h-4 w-4 text-[#ffd97d]" />
            Twin Explorers Breached the Grand Vault!
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Row: Key Alcove -- Central Hall -- Vault Gate -- Grand Vault */}
      <div className="mx-auto grid max-w-4xl grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] items-center">
        {renderRoom("key_alcove")}
        <div className="h-3 w-4 border-y-2 border-[#755b43] bg-[#e9dcc2] sm:w-6" />
        {renderRoom("central_hall")}
        <div className="h-3 w-4 border-y-2 border-[#755b43] bg-[#e9dcc2] sm:w-6" />
        {renderRoom("vault_gate")}
        <div className="relative flex h-6 w-7 items-center justify-center sm:w-10">
          <div className="h-3 w-full border-y-2 border-[#755b43] bg-[#e9dcc2]" />
          <motion.div
            key={state.vault_unlocked ? "open" : state.plate_west_pressed ? "plate_on" : "locked"}
            initial={{ scale: 0.8 }}
            animate={{ scale: 1 }}
            className={`absolute flex h-8 w-8 items-center justify-center rounded-lg border-2 shadow ${
              state.vault_unlocked
                ? "border-[#235238] bg-[#3b7a57] text-[#fbf6ec]"
                : state.plate_west_pressed
                ? "border-[#9b5b10] bg-[#d98a2b] text-[#2c221a]"
                : "border-[#5c2317] bg-[#c84b31] text-[#fbf6ec]"
            }`}
            title={
              state.vault_unlocked
                ? "Vault Unlocked!"
                : state.plate_west_pressed
                ? "Plate Held! Ready for Key"
                : "Locked (Needs Plate + Key)"
            }
          >
            {state.vault_unlocked ? <LockOpen className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
          </motion.div>
        </div>
        {renderRoom("grand_vault")}
      </div>

      {/* Vertical connector Foyer <-> Central Hall */}
      <div className="mx-auto grid max-w-4xl grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] items-center">
        <div />
        <div />
        <div className="flex h-8 justify-center">
          <div className="h-full w-3.5 border-x-2 border-[#755b43] bg-[#e9dcc2]" />
        </div>
        <div />
        <div />
        <div />
        <div />
      </div>

      {/* Bottom Row: Plate Room West -- Foyer */}
      <div className="mx-auto grid max-w-4xl grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] items-center">
        {renderRoom("plate_west")}
        <div className="h-3 w-4 border-y-2 border-[#755b43] bg-[#e9dcc2] sm:w-6" />
        {renderRoom("foyer")}
        <div />
        <div className="col-span-3 flex flex-col items-start gap-1.5 rounded-xl border border-[#d9c9ac] bg-[#fbf6ec]/80 px-3 py-2 text-[11px] font-bold text-[#5c3d22]">
          <span className="flex items-center gap-1.5">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                state.plate_west_pressed ? "bg-[#3b7a57]" : "bg-[#c84b31]"
              }`}
            />
            West Plate: {state.plate_west_pressed ? "HELD OPEN" : "Released"}
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                state.has_key ? "bg-[#d98a2b]" : "bg-[#a8957c]"
              }`}
            />
            Locksmith Key: {state.has_key ? "Collected" : "In Key Alcove"}
          </span>
        </div>
      </div>
    </div>
  );
}
