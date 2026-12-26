import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import {
  Sparkles,
  ArrowLeftRight,
  Stamp,
  Skull,
  Send,
  Bot,
  RotateCcw,
} from "lucide-react";
import type { SpymasterCard, SpymasterState } from "../types";

interface SpymasterBoardProps {
  state: SpymasterState;
  busy: boolean;
  onGiveClue: (clue: string, count: number) => void;
  onFlipCard: (word: string) => void;
  onStepAI: () => void;
  onSwapRole: (nextRole: "human_spymaster" | "ai_spymaster") => void;
  onReset: () => void;
}

function cardStyle(card: SpymasterCard, isSpymaster: boolean): string {
  if (card.revealed) {
    if (card.kind === "team") return "border-[#235238] bg-[#3b7a57] text-[#fbf6ec] shadow-md";
    if (card.kind === "trap") return "border-[#5c2317] bg-[#c84b31] text-[#fbf6ec] shadow-md";
    return "border-[#b8a58b] bg-[#e5d8c0] text-[#6c5b4c]";
  }
  if (isSpymaster) {
    if (card.kind === "team") return "border-[#3b7a57]/60 bg-[#e3f0e7] text-[#235238]";
    if (card.kind === "trap") return "border-[#c84b31]/70 bg-[#f9e3dd] text-[#7c2716]";
    return "border-[#d9c9ac] bg-[#fffcf5] text-[#2c221a]";
  }
  return "border-[#c9b79a] bg-[#fffcf5] text-[#2c221a] hover:border-[#8c6239] hover:bg-[#fdf0d6]";
}

export function SpymasterBoard({
  state,
  busy,
  onGiveClue,
  onFlipCard,
  onStepAI,
  onSwapRole,
  onReset,
}: SpymasterBoardProps) {
  const [clueWord, setClueWord] = useState("");
  const [clueCount, setClueCount] = useState(2);
  const [logRef] = useAutoAnimate<HTMLUListElement>();

  const isHumanSpymaster = state.role === "human_spymaster";

  const handleClueSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clueWord.trim()) return;
    onGiveClue(clueWord.trim().toUpperCase(), clueCount);
    setClueWord("");
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="map-board relative overflow-hidden rounded-2xl px-4 pb-6 pt-20 sm:px-6 sm:pb-7 sm:pt-24">
        <span className="absolute top-3 left-3 h-2.5 w-2.5 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22]" />
        <span className="absolute top-3 right-3 h-2.5 w-2.5 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22]" />
        <span className="absolute bottom-3 left-3 h-2.5 w-2.5 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22]" />
        <span className="absolute bottom-3 right-3 h-2.5 w-2.5 rounded-full bg-[#d9a85c] ring-2 ring-[#5c3d22]" />

        {/* Clue ribbon */}
        <div className="absolute top-4 left-1/2 z-20 flex -translate-x-1/2 flex-wrap items-center justify-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border-2 border-[#d98a2b] bg-[#fffcf5] px-4 py-1 text-xs font-extrabold text-[#2c221a] shadow-md">
            <Sparkles className="h-3.5 w-3.5 text-[#d98a2b]" />
            {state.current_clue ? (
              <span>
                Clue: <span className="font-mono-code text-[#3b7a57]">{state.current_clue.word}</span> ·{" "}
                {state.current_clue.count} ({state.guesses_left} left)
              </span>
            ) : (
              <span>{isHumanSpymaster ? "Give a 1-word clue below" : "Click 'AI Give Clue' below"}</span>
            )}
          </div>
          {state.won && (
            <span className="rounded-full bg-[#3b7a57] px-3 py-1 text-xs font-extrabold text-[#fbf6ec] shadow">
              Victory!
            </span>
          )}
          {state.failed && (
            <span className="rounded-full bg-[#c84b31] px-3 py-1 text-xs font-extrabold text-[#fbf6ec] shadow">
              Quest Ended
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
              className="mx-auto mb-4 max-w-lg rounded-2xl border-[1.5px] border-[#cbb896] bg-[#fffcf5] px-4 py-2 text-center text-xs font-bold text-[#2c221a] shadow-md"
            >
              {state.last_reason}
            </motion.div>
          )}
        </AnimatePresence>

        {/* 4x4 Word Card Grid */}
        <div className="mx-auto grid max-w-2xl grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          {state.cards.map((card) => {
            const canClick = !busy && !state.won && !state.failed && !card.revealed && !isHumanSpymaster;
            return (
              <motion.button
                key={card.word}
                layout
                whileHover={canClick ? { y: -2 } : undefined}
                whileTap={canClick ? { scale: 0.97 } : undefined}
                disabled={!canClick}
                onClick={() => onFlipCard(card.word)}
                className={`relative flex h-20 flex-col items-center justify-center rounded-xl border-2 px-2 text-center font-display text-sm font-bold tracking-wide transition sm:h-24 ${cardStyle(
                  card,
                  isHumanSpymaster
                )} ${canClick ? "cursor-pointer" : "cursor-default"}`}
              >
                <span>{card.word}</span>
                {card.revealed && card.kind === "team" && (
                  <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#fbf6ec]/20 px-2 py-0.5 text-[10px] font-sans font-extrabold">
                    <Stamp className="h-3 w-3" /> SEALED
                  </span>
                )}
                {card.revealed && card.kind === "trap" && (
                  <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-sans font-extrabold">
                    <Skull className="h-3 w-3" /> CURSE
                  </span>
                )}
                {!card.revealed && isHumanSpymaster && card.kind === "team" && (
                  <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-[#3b7a57]" title="Team card" />
                )}
                {!card.revealed && isHumanSpymaster && card.kind === "trap" && (
                  <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-[#c84b31]" title="Curse card" />
                )}
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Controls Bar */}
      <div className="tabletop-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <button
          onClick={() => onSwapRole(isHumanSpymaster ? "ai_spymaster" : "human_spymaster")}
          className="tactile-btn inline-flex items-center gap-1.5 rounded-full border border-[#d9c9ac] bg-[#fdf0d6] px-3.5 py-1.5 text-xs font-extrabold text-[#5c3d22]"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
          {isHumanSpymaster ? "Role: Human Spymaster" : "Role: AI Spymaster"}
        </button>

        {isHumanSpymaster ? (
          <form onSubmit={handleClueSubmit} className="flex flex-1 flex-wrap items-center gap-2">
            <input
              value={clueWord}
              onChange={(e) => setClueWord(e.target.value)}
              placeholder="1-word clue (e.g. TREASURE)..."
              className="min-w-[180px] flex-1 rounded-xl border border-[#d9c9ac] bg-[#fffcf5] px-3 py-2 text-xs font-bold text-[#2c221a]"
            />
            <select
              value={clueCount}
              onChange={(e) => setClueCount(Number(e.target.value))}
              className="rounded-xl border border-[#d9c9ac] bg-[#fffcf5] px-2.5 py-2 text-xs font-bold"
            >
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={busy || !clueWord.trim() || state.won || state.failed}
              className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-[#3b7a57] px-3.5 py-2 text-xs font-extrabold text-[#fbf6ec] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" /> Give Clue
            </button>
            <button
              type="button"
              onClick={onStepAI}
              disabled={busy || state.won || state.failed}
              className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-[#d98a2b] px-3.5 py-2 text-xs font-extrabold text-[#2c221a] disabled:opacity-50"
            >
              <Bot className="h-4 w-4" /> AI Guess
            </button>
          </form>
        ) : (
          <button
            onClick={onStepAI}
            disabled={busy || state.won || state.failed}
            className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-[#d98a2b] px-4 py-2 text-xs font-extrabold text-[#2c221a] disabled:opacity-50"
          >
            <Bot className="h-4 w-4" /> AI Give Clue
          </button>
        )}

        <button
          onClick={onReset}
          className="tactile-btn rounded-xl border border-[#d9c9ac] bg-[#fffcf5] p-2 text-[#5c3d22]"
          title="New 4×4 board"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
      </div>

      {/* AutoAnimate Clue & Deduction History */}
      {state.history.length > 0 && (
        <div className="tabletop-card rounded-2xl p-4">
          <h4 className="mb-2 font-display text-base font-bold text-[#2c221a]">
            Clue & Deduction Log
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
