import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BookOpen, ChevronDown, Bot, User, Compass } from "lucide-react";

interface MissionStripProps {
  goal: string;
  aiRole: string;
  humanRole: string;
  status: string;
}

export function MissionStrip({ goal, aiRole, humanRole, status }: MissionStripProps) {
  const [open, setOpen] = useState(true);

  return (
    <section className="tabletop-card rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#fdf0d6] text-[#8c6239] ring-1 ring-[#d9c9ac]">
            <BookOpen className="h-3.5 w-3.5" />
          </span>
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#5c3d22]">
            Mission / How This Works
          </span>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[#8c6239] transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div className="mt-2.5 space-y-2 border-t border-[#e8dac0] pt-2.5 text-xs leading-relaxed text-[#3c2f23]">
              <p className="font-bold text-[#2c221a]">{goal}</p>
              <div className="grid gap-1.5 sm:grid-cols-2">
                <div className="flex items-start gap-1.5 rounded-lg bg-[#fdf0d6]/70 px-2.5 py-1.5">
                  <Bot className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#b86d14]" />
                  <span>
                    <strong className="text-[#5c3d22]">AI Role:</strong> {aiRole}
                  </span>
                </div>
                <div className="flex items-start gap-1.5 rounded-lg bg-[#e3f0e7]/75 px-2.5 py-1.5">
                  <User className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#3b7a57]" />
                  <span>
                    <strong className="text-[#235238]">Your Role:</strong> {humanRole}
                  </span>
                </div>
              </div>
              <div className="flex items-start gap-1.5 rounded-lg bg-[#f2e8d5]/70 px-2.5 py-1.5 text-[11px] font-semibold text-[#5c3d22]">
                <Compass className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8c6239]" />
                <span>
                  <strong className="text-[#2c221a]">Now:</strong> {status}
                </span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
