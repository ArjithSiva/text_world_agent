import { AnimatePresence, motion } from "motion/react";
import { X, Brain, Shield, Database, Compass, Users, ScrollText, Grid3x3 } from "lucide-react";

interface GuideModalProps {
  open: boolean;
  onClose: () => void;
}

const GAMES_SUMMARY = [
  {
    icon: Compass,
    title: "Classic Dungeon",
    desc: "4-room quest: explore fog of war, grab the key, unlock the door, claim the treasure.",
    color: "text-[#8c6239] bg-[#fdf0d6]",
  },
  {
    icon: Users,
    title: "Twin Explorers",
    desc: "6-room True Co-Op: you hold pressure plates while the AI Locksmith fetches the key.",
    color: "text-[#3b7a57] bg-[#e3f0e7]",
  },
  {
    icon: ScrollText,
    title: "Parchment Spymaster",
    desc: "4×4 word deduction with wax-seal reveals and Role Swap between clue-giver and guesser.",
    color: "text-[#8c6239] bg-[#fdf0d6]",
  },
  {
    icon: Grid3x3,
    title: "Mimic & Relic Grid",
    desc: "5×5 deduction grid: uncover Golden Relics, avoid Mimics, and watch AI beliefs update.",
    color: "text-[#c84b31] bg-[#f9e3dd]",
  },
];

export function GuideModal({ open, onClose }: GuideModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2c221a]/45 p-3 backdrop-blur-[2px] sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="tabletop-card max-h-[90dvh] w-full max-w-2xl overflow-y-auto overflow-x-hidden rounded-2xl p-5 sm:p-6"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-[#2c221a] sm:text-2xl">
                  How Text World Agent Works
                </h2>
                <p className="text-xs text-[#6c5b4c] sm:text-sm">
                  A quick beginner guide to brains, personas, memory slices, and the 4 tabletop games.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close guide"
                className="shrink-0 rounded-xl border border-[#d9c9ac] bg-[#f2e8d5] p-2 text-[#2c221a] hover:bg-[#e8dac0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#d9c9ac] bg-[#fbf6ec] p-3.5">
                <div className="mb-1.5 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-[#5c3d22]">
                  <Brain className="h-4 w-4 text-[#d98a2b]" />
                  Brain vs. Persona
                </div>
                <p className="text-xs leading-relaxed text-[#3c2f23]">
                  Your <strong>Model (Brain)</strong> decides what move to make next. The{" "}
                  <strong>Persona</strong> dropdown only changes the AI&apos;s voice and commentary
                  style — never the rules or intelligence.
                </p>
              </div>

              <div className="rounded-xl border border-[#d9c9ac] bg-[#fbf6ec] p-3.5">
                <div className="mb-1.5 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-[#5c3d22]">
                  <Database className="h-4 w-4 text-[#3b7a57]" />
                  World Model vs. Chat History
                </div>
                <p className="text-xs leading-relaxed text-[#3c2f23]">
                  Instead of feeding a long chat log, the engine builds a compact{" "}
                  <strong>World Slice</strong> JSON each turn. Whenever reality contradicts a guess,
                  <strong> Belief Corrections</strong> update the map live.
                </p>
              </div>
            </div>

            <div className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#6c5b4c]">
              <Shield className="h-3.5 w-3.5 text-[#8c6239]" />
              4 Tabletop Games Included
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {GAMES_SUMMARY.map(({ icon: Icon, title, desc, color }) => (
                <div
                  key={title}
                  className="flex items-start gap-2.5 rounded-xl border border-[#e8dac0] bg-[#fffcf5] p-3"
                >
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${color}`}>
                    <Icon className="h-4.5 w-4.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-display text-sm font-bold text-[#2c221a]">{title}</div>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#6c5b4c]">{desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="tactile-btn rounded-xl bg-[#3b7a57] px-4 py-2 text-xs font-extrabold text-[#fbf6ec] hover:bg-[#316849]"
              >
                Got It — Let&apos;s Play
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
