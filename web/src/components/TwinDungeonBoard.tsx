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
  MessageSquareQuote,
} from "lucide-react";
import type { TwinState } from "../types";

interface TwinDungeonBoardProps {
  state: TwinState;
}

const ROOM_META: Record<string, { label: string; style: string }> = {
  plate_west: { label: "Plate West", style: "storage-room-tile" },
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
      <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#235238] bg-[#3b7a57] text-[#fbf6ec] shadow-md sm:h-10 sm:w-10">
        <User className="h-3.5 w-3.5 sm:h-5 sm:w-5" />
      </div>
      <span className="mt-0.5 rounded bg-[#3b7a57] px-1 py-px text-[8px] font-extrabold text-[#fbf6ec] sm:px-1.5 sm:text-[9px]">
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
      <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#5c3d22] bg-[#d98a2b] text-[#2c221a] shadow-md sm:h-10 sm:w-10">
        <Wrench className="h-3.5 w-3.5 sm:h-4.5 sm:w-4.5" />
      </div>
      <span className="mt-0.5 rounded bg-[#8c6239] px-1 py-px text-[8px] font-extrabold text-[#fbf6ec] sm:px-1.5 sm:text-[9px]">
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

    return (
      <div key={id} className="flex min-w-0 flex-col items-center">
        <div
          className={`relative flex aspect-square w-full max-w-[168px] flex-col items-center justify-center rounded-xl p-1 sm:aspect-auto sm:h-32 sm:rounded-2xl sm:p-2 ${
            isKnown ? meta.style : "fog-room"
          } ${
            hasAI
              ? "ring-3 ring-[#d98a2b]/50 sm:ring-4"
              : hasScout
              ? "ring-3 ring-[#3b7a57]/40 sm:ring-4"
              : ""
          }`}
        >
          {showPlate && (
            <span
              title={state.plate_west_pressed ? "Plate PRESSED — holding Vault Gate!" : "Pressure Plate"}
              className={`absolute top-1 right-1 flex items-center gap-0.5 rounded-full px-1 py-0.5 text-[7px] font-extrabold sm:top-2 sm:right-2 sm:gap-1 sm:px-1.5 sm:text-[9px] ${
                state.plate_west_pressed
                  ? "bg-[#3b7a57] text-[#fbf6ec] shadow-[0_0_10px_rgba(59,122,87,0.75)]"
                  : "bg-[#fbf6ec]/85 text-[#8c6239]"
              }`}
            >
              <CircleDot className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
              {state.plate_west_pressed ? "ON" : "PLT"}
            </span>
          )}

          {!isKnown ? (
            <motion.div
              animate={{ opacity: [0.6, 1, 0.6] }}
              transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
              className="flex flex-col items-center gap-0.5 text-[#8a7661] sm:gap-1"
            >
              <HelpCircle className="h-5 w-5 text-[#a8823c] sm:h-8 sm:w-8" />
              <span className="text-[8px] font-bold uppercase tracking-wider sm:text-[10px]">Fog</span>
            </motion.div>
          ) : (
            <div className="flex flex-wrap items-center justify-center gap-1 sm:gap-2">
              {hasScout && <ScoutPawn />}
              {hasAI && <LocksmithPawn />}
              {showKey && (
                <motion.div
                  animate={{ y: [0, -3, 0] }}
                  transition={{ duration: 2, repeat: Infinity }}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#fdf0d6] ring-2 ring-[#d98a2b]/70 sm:h-10 sm:w-10 sm:rounded-xl"
                >
                  <KeyRound className="h-4 w-4 text-[#b86d14] sm:h-5 sm:w-5" />
                </motion.div>
              )}
              {showGem && !hasAI && (
                <motion.div
                  animate={{ scale: [1, 1.08, 1] }}
                  transition={{ duration: 1.8, repeat: Infinity }}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#fdf0d6] ring-2 ring-[#d98a2b] sm:h-10 sm:w-10 sm:rounded-xl"
                >
                  <Gem className="h-4 w-4 text-[#c97a16] sm:h-5 sm:w-5" />
                </motion.div>
              )}
              {!hasScout && !hasAI && !showKey && !showGem && (
                <span className="text-[9px] font-bold uppercase tracking-wide text-[#755b43]/70 sm:text-[10px]">
                  Clear
                </span>
              )}
            </div>
          )}
        </div>

        <span className="mt-1 text-center font-display text-[10px] font-bold leading-tight text-[#3c2f23] sm:mt-1.5 sm:text-sm">
          {meta.label}
        </span>
      </div>
    );
  };

  return (
    <div className="map-board relative flex w-full max-w-full flex-col gap-4 overflow-hidden rounded-2xl px-2.5 py-5 sm:gap-5 sm:px-6 sm:py-7">
      <span className="absolute top-2.5 left-2.5 h-2 w-2 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22] sm:top-3 sm:left-3 sm:h-2.5 sm:w-2.5" />
      <span className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22] sm:top-3 sm:right-3 sm:h-2.5 sm:w-2.5" />
      <span className="absolute bottom-2.5 left-2.5 h-2 w-2 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22] sm:bottom-3 sm:left-3 sm:h-2.5 sm:w-2.5" />
      <span className="absolute bottom-2.5 right-2.5 h-2 w-2 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22] sm:bottom-3 sm:right-3 sm:h-2.5 sm:w-2.5" />

      {/* Victory Banner */}
      <AnimatePresence>
        {state.won && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className="mx-auto flex items-center gap-2 rounded-full border-2 border-[#d98a2b] bg-[#3b7a57] px-4 py-1.5 text-xs font-extrabold text-[#fbf6ec] shadow-lg sm:text-sm"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-[#ffd97d]" />
            Twin Explorers Breached the Grand Vault!
          </motion.div>
        )}
      </AnimatePresence>

      {/* Docked AI Thought Bubble — never overlaps rooms or corridors */}
      <AnimatePresence mode="wait">
        {state.last_reason && (
          <motion.div
            key={state.last_reason}
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            className="mx-auto flex w-full max-w-xl items-start gap-2 rounded-2xl border-[1.5px] border-[#cbb896] bg-[#fffcf5] px-3.5 py-2 text-left text-xs font-semibold leading-snug text-[#2c221a] shadow-sm"
          >
            <MessageSquareQuote className="mt-0.5 h-4 w-4 shrink-0 text-[#d98a2b]" />
            <span className="min-w-0 break-words">{state.last_reason}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 6-Room Layout */}
      <div className="mx-auto w-full max-w-4xl">
        {/* Top Row: Key Alcove -- Central Hall -- Vault Gate -- Grand Vault */}
        <div className="grid grid-cols-[minmax(0,1fr)_8px_minmax(0,1fr)_8px_minmax(0,1fr)_24px_minmax(0,1fr)] items-start sm:grid-cols-[minmax(0,1fr)_22px_minmax(0,1fr)_22px_minmax(0,1fr)_40px_minmax(0,1fr)]">
          {renderRoom("key_alcove")}
          <div className="flex aspect-square items-center sm:aspect-auto sm:h-32">
            <div className="h-2 w-full border-y-2 border-[#755b43] bg-[#e9dcc2] sm:h-3" />
          </div>
          {renderRoom("central_hall")}
          <div className="flex aspect-square items-center sm:aspect-auto sm:h-32">
            <div className="h-2 w-full border-y-2 border-[#755b43] bg-[#e9dcc2] sm:h-3" />
          </div>
          {renderRoom("vault_gate")}
          <div className="relative flex aspect-square items-center justify-center sm:aspect-auto sm:h-32">
            <div className="h-2 w-full border-y-2 border-[#755b43] bg-[#e9dcc2] sm:h-3" />
            <motion.div
              key={state.vault_unlocked ? "open" : state.plate_west_pressed ? "plate_on" : "locked"}
              initial={{ scale: 0.8 }}
              animate={{ scale: 1 }}
              className={`absolute flex h-6 w-6 items-center justify-center rounded-md border-2 shadow sm:h-8 sm:w-8 sm:rounded-lg ${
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
              {state.vault_unlocked ? (
                <LockOpen className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              ) : (
                <Lock className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              )}
            </motion.div>
          </div>
          {renderRoom("grand_vault")}
        </div>

        {/* Vertical connector Foyer <-> Central Hall */}
        <div className="grid grid-cols-[minmax(0,1fr)_8px_minmax(0,1fr)_8px_minmax(0,1fr)_24px_minmax(0,1fr)] items-center sm:grid-cols-[minmax(0,1fr)_22px_minmax(0,1fr)_22px_minmax(0,1fr)_40px_minmax(0,1fr)]">
          <div />
          <div />
          <div className="flex h-6 justify-center sm:h-8">
            <div className="h-full w-2.5 border-x-2 border-[#755b43] bg-[#e9dcc2] sm:w-3.5" />
          </div>
          <div />
          <div />
          <div />
          <div />
        </div>

        {/* Bottom Row: Plate Room West -- Foyer + Status */}
        <div className="grid grid-cols-[minmax(0,1fr)_8px_minmax(0,1fr)_8px_minmax(0,1fr)_24px_minmax(0,1fr)] items-start sm:grid-cols-[minmax(0,1fr)_22px_minmax(0,1fr)_22px_minmax(0,1fr)_40px_minmax(0,1fr)]">
          {renderRoom("plate_west")}
          <div className="flex aspect-square items-center sm:aspect-auto sm:h-32">
            <div className="h-2 w-full border-y-2 border-[#755b43] bg-[#e9dcc2] sm:h-3" />
          </div>
          {renderRoom("foyer")}
          <div />
          <div className="col-span-3 flex flex-col items-start gap-1 rounded-xl border border-[#d9c9ac] bg-[#fbf6ec]/85 px-2.5 py-2 text-[10px] font-bold text-[#5c3d22] sm:gap-1.5 sm:px-3 sm:text-[11px]">
            <span className="flex items-center gap-1.5">
              <span
                className={`h-2 w-2 shrink-0 rounded-full sm:h-2.5 sm:w-2.5 ${
                  state.plate_west_pressed ? "bg-[#3b7a57]" : "bg-[#c84b31]"
                }`}
              />
              <span className="truncate">
                Plate: {state.plate_west_pressed ? "HELD OPEN" : "Released"}
              </span>
            </span>
            <span className="flex items-center gap-1.5">
              <span
                className={`h-2 w-2 shrink-0 rounded-full sm:h-2.5 sm:w-2.5 ${
                  state.has_key ? "bg-[#d98a2b]" : "bg-[#a8957c]"
                }`}
              />
              <span className="truncate">
                Key: {state.has_key ? "Collected" : "In Alcove"}
              </span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
