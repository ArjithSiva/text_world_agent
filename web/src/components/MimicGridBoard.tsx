import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import {
  Gem,
  Skull,
  Heart,
  Eye,
  EyeOff,
  Bot,
  RotateCcw,
  Users,
  Swords,
  Check,
  AlertTriangle,
  HelpCircle,
} from "lucide-react";
import type { MimicState, MimicTile } from "../types";

interface MimicGridBoardProps {
  state: MimicState;
  busy: boolean;
  onFlipTile: (tileId: string) => void;
  onStepAI: () => void;
  onSwitchMode: (mode: "vs_ai" | "coop") => void;
  onReset: () => void;
}

const COLS = ["A", "B", "C", "D", "E"];

function beliefBadge(tile: MimicTile, showBeliefs: boolean) {
  if (tile.revealed || !showBeliefs) return null;
  if (tile.belief === "safe") {
    return (
      <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#3b7a57] text-[#fbf6ec]" title="AI believes SAFE">
        <Check className="h-2.5 w-2.5" strokeWidth={3} />
      </span>
    );
  }
  if (tile.belief === "mimic") {
    return (
      <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#c84b31] text-[#fbf6ec]" title="AI flags MIMIC">
        <AlertTriangle className="h-2.5 w-2.5" strokeWidth={2.8} />
      </span>
    );
  }
  if (tile.belief === "suspect") {
    return (
      <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#d98a2b] text-[#2c221a]" title="AI suspects possible mimic">
        <HelpCircle className="h-2.5 w-2.5" strokeWidth={2.8} />
      </span>
    );
  }
  return null;
}

export function MimicGridBoard({
  state,
  busy,
  onFlipTile,
  onStepAI,
  onSwitchMode,
  onReset,
}: MimicGridBoardProps) {
  const [showBeliefs, setShowBeliefs] = useState(true);
  const [logRef] = useAutoAnimate<HTMLUListElement>();

  return (
    <div className="flex flex-col gap-4">
      <div className="map-board relative flex flex-col gap-3.5 overflow-hidden rounded-2xl px-2.5 py-5 sm:gap-4 sm:px-6 sm:py-6">
        <span className="absolute top-2.5 left-2.5 h-2 w-2 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22] sm:top-3 sm:left-3 sm:h-2.5 sm:w-2.5" />
        <span className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22] sm:top-3 sm:right-3 sm:h-2.5 sm:w-2.5" />
        <span className="absolute bottom-2.5 left-2.5 h-2 w-2 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22] sm:bottom-3 sm:left-3 sm:h-2.5 sm:w-2.5" />
        <span className="absolute bottom-2.5 right-2.5 h-2 w-2 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22] sm:bottom-3 sm:right-3 sm:h-2.5 sm:w-2.5" />

        {/* Status ribbon */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-[#d9c9ac] bg-[#fffcf5] px-3 py-1 text-xs font-extrabold text-[#c84b31] shadow-sm">
            {Array.from({ length: 3 }).map((_, i) => (
              <Heart
                key={i}
                className={`h-3.5 w-3.5 ${i < state.hearts_left ? "fill-[#c84b31] text-[#c84b31]" : "text-[#d9c9ac]"}`}
              />
            ))}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d98a2b]/60 bg-[#fdf0d6] px-3 py-1 text-xs font-extrabold text-[#6e4826] shadow-sm">
            <Gem className="h-3.5 w-3.5 text-[#c97a16]" />
            {state.human_relics + state.ai_relics} / {state.total_relics} Relics
          </span>
          {state.won && (
            <span className="rounded-full bg-[#3b7a57] px-3 py-1 text-xs font-extrabold text-[#fbf6ec] shadow">
              Victory!
            </span>
          )}
          {state.failed && (
            <span className="rounded-full bg-[#c84b31] px-3 py-1 text-xs font-extrabold text-[#fbf6ec] shadow">
              Out of Hearts!
            </span>
          )}
        </div>

        {/* AI Thought Bubble */}
        <AnimatePresence mode="wait">
          {state.last_reason && (
            <motion.div
              key={state.last_reason}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="mx-auto w-full max-w-lg rounded-2xl border-[1.5px] border-[#cbb896] bg-[#fffcf5] px-3.5 py-2 text-center text-xs font-bold leading-snug text-[#2c221a] shadow-sm"
            >
              {state.last_reason}
            </motion.div>
          )}
        </AnimatePresence>

        {/* 5x5 Carved Wooden Tile Grid */}
        <div className="mx-auto w-full max-w-md">
          <div className="mb-1.5 grid grid-cols-[18px_repeat(5,minmax(0,1fr))] gap-1.5 text-center font-mono-code text-[10px] font-bold text-[#6c5b4c] sm:grid-cols-[24px_repeat(5,minmax(0,1fr))] sm:gap-2 sm:text-[11px]">
            <div />
            {COLS.map((c) => (
              <div key={c}>{c}</div>
            ))}
          </div>
          <div className="flex flex-col gap-1.5 sm:gap-2">
            {[0, 1, 2, 3, 4].map((r) => (
              <div key={r} className="grid grid-cols-[18px_repeat(5,minmax(0,1fr))] items-center gap-1.5 sm:grid-cols-[24px_repeat(5,minmax(0,1fr))] sm:gap-2">
                <div className="text-center font-mono-code text-[10px] font-bold text-[#6c5b4c] sm:text-[11px]">
                  {r + 1}
                </div>
                {state.tiles
                  .filter((t) => t.r === r)
                  .map((tile) => {
                    const canClick = !busy && !state.won && !state.failed && !tile.revealed;
                    const isEndReveal = !tile.revealed && (state.won || state.failed);
                    return (
                      <motion.button
                        key={tile.id}
                        whileHover={canClick ? { y: -2 } : undefined}
                        whileTap={canClick ? { scale: 0.94 } : undefined}
                        animate={
                          tile.revealed && tile.kind === "mimic"
                            ? { rotate: [0, -5, 5, -3, 0] }
                            : undefined
                        }
                        transition={{ duration: 0.35 }}
                        disabled={!canClick}
                        onClick={() => onFlipTile(tile.id)}
                        className={`relative flex aspect-square flex-col items-center justify-center rounded-xl border-2 font-mono-code text-sm font-extrabold transition ${
                          tile.revealed
                            ? tile.kind === "relic"
                              ? "border-[#b86d14] bg-[#fdf0d6] text-[#9b5b10] shadow-inner"
                              : tile.kind === "mimic"
                              ? "border-[#5c2317] bg-[#c84b31] text-[#fbf6ec] shadow-inner"
                              : "border-[#c7b392] bg-[#f7efe0] text-[#3c2f23]"
                            : isEndReveal
                            ? tile.kind === "relic"
                              ? "border-[#d98a2b]/60 bg-[#fdf0d6]/70 text-[#b86d14]"
                              : tile.kind === "mimic"
                              ? "border-[#c84b31]/60 bg-[#f9e3dd] text-[#c84b31]"
                              : "border-[#d9c9ac] bg-[#e9dcc2]/60 text-[#8c6239]/50"
                            : "border-[#7a5430] bg-gradient-to-b from-[#d8b17d] to-[#c49761] text-[#4a3118] shadow-[0_3px_0_#6e4826] hover:brightness-105 cursor-pointer"
                        }`}
                      >
                        {beliefBadge(tile, showBeliefs)}
                        {tile.revealed || isEndReveal ? (
                          tile.kind === "relic" ? (
                            <div className="flex flex-col items-center">
                              <Gem className="h-5 w-5 text-[#c97a16]" />
                              {tile.clue !== null && (
                                <span className="text-[10px] leading-none text-[#755b43]">
                                  {tile.clue}
                                </span>
                              )}
                            </div>
                          ) : tile.kind === "mimic" ? (
                            <Skull className="h-5 w-5" />
                          ) : (
                            <span className={tile.clue === 0 ? "text-[#9c8c7b]" : "text-[#2c221a]"}>
                              {tile.clue ?? ""}
                            </span>
                          )
                        ) : (
                          <span className="text-[11px] opacity-75">{tile.id}</span>
                        )}
                      </motion.button>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="tabletop-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onSwitchMode(state.match_mode === "vs_ai" ? "coop" : "vs_ai")}
            className="tactile-btn inline-flex items-center gap-1.5 rounded-full border border-[#d9c9ac] bg-[#fdf0d6] px-3.5 py-1.5 text-xs font-extrabold text-[#5c3d22]"
          >
            {state.match_mode === "vs_ai" ? <Swords className="h-3.5 w-3.5" /> : <Users className="h-3.5 w-3.5" />}
            Mode: {state.match_mode === "vs_ai" ? "Vs. AI" : "Co-Op"}
          </button>

          <button
            onClick={() => setShowBeliefs((b) => !b)}
            className={`tactile-btn inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-extrabold ${
              showBeliefs
                ? "border-[#3b7a57]/50 bg-[#e3f0e7] text-[#235238]"
                : "border-[#d9c9ac] bg-[#fbf6ec] text-[#6c5b4c]"
            }`}
          >
            {showBeliefs ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            AI Beliefs
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onStepAI}
            disabled={busy || state.won || state.failed}
            className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-[#d98a2b] px-4 py-2 text-xs font-extrabold text-[#2c221a] shadow-[0_2px_0_#9b5b10] hover:bg-[#c97c1e] disabled:opacity-50"
          >
            <Bot className="h-4 w-4" /> Step AI Turn
          </button>
          <button
            onClick={onReset}
            className="tactile-btn rounded-xl border border-[#d9c9ac] bg-[#fffcf5] p-2 text-[#5c3d22]"
            title="New 5×5 grid"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Deduction History */}
      {state.history.length > 0 && (
        <div className="tabletop-card rounded-2xl p-4">
          <h4 className="mb-2 font-display text-base font-bold text-[#2c221a]">
            Flip & Deduction Log
          </h4>
          <ul ref={logRef} className="flex max-h-40 flex-col gap-1.5 overflow-y-auto text-xs">
            {[...state.history].reverse().map((h, i) => (
              <li
                key={`${h.step}-${h.action}-${i}`}
                className="flex items-center justify-between gap-2 rounded-lg bg-[#f2e8d5]/65 px-3 py-1.5 font-semibold text-[#3c2f23]"
              >
                <span>
                  <strong className="uppercase text-[#8c6239]">{h.actor}:</strong> {h.response || h.action}
                </span>
                <span className="font-mono-code text-[10px] text-[#6c5b4c]">#{h.step}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
