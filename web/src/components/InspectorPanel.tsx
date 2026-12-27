import { useAutoAnimate } from "@formkit/auto-animate/react";
import { KeyRound, Gem, LockOpen, Ghost, Compass } from "lucide-react";
import type { WorldModelData, WorldSliceData } from "../types";

interface InspectorPanelProps {
  worldModel: WorldModelData;
  worldSlice: WorldSliceData;
  step: number;
  maxSteps: number;
  mockBaselineSteps?: number;
}

export function InspectorPanel({
  worldModel,
  worldSlice,
  step,
  maxSteps,
  mockBaselineSteps = 7,
}: InspectorPanelProps) {
  const [correctionsRef] = useAutoAnimate<HTMLUListElement>();
  const inventory = worldModel.inventory || [];
  const corrections = worldModel.corrections || [];

  const mockProgress = Math.min(100, (step / mockBaselineSteps) * 100);
  const currentProgress = Math.min(100, (step / maxSteps) * 100);

  return (
    <div className="flex flex-col gap-4">
      {/* Inventory */}
      <section className="tabletop-card rounded-2xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-[#2c221a]">Inventory</h3>
          <span className="rounded-full bg-[#f2e8d5] px-2.5 py-0.5 font-mono-code text-xs font-semibold text-[#5c3d22]">
            Turn {step} / {maxSteps}
          </span>
        </div>
        <div className="flex gap-3">
          {[0, 1].map((idx) => {
            const item = inventory[idx];
            return (
              <div
                key={idx}
                className={`flex h-20 w-24 flex-col items-center justify-center rounded-xl border-2 transition ${
                  item
                    ? "border-[#d98a2b] bg-[#fdf0d6] shadow-inner"
                    : "border-dashed border-[#cbb896] bg-[#fbf6ec]"
                }`}
              >
                {item === "key" ? (
                  <>
                    <KeyRound className="h-7 w-7 text-[#b86d14]" />
                    <span className="mt-1 text-[11px] font-bold text-[#5c3d22]">Golden Key</span>
                  </>
                ) : item === "treasure" ? (
                  <>
                    <Gem className="h-7 w-7 text-[#c97a16]" />
                    <span className="mt-1 text-[11px] font-bold text-[#5c3d22]">Treasure</span>
                  </>
                ) : (
                  <span className="text-[11px] font-semibold text-[#a8957c]">Empty</span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* World Slice Inspector */}
      <section className="tabletop-card rounded-2xl p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-[#2c221a]">World Slice Inspector</h3>
          <span className="rounded-full bg-[#e3f0e7] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#3b7a57]">
            Live
          </span>
        </div>
        <p className="mb-2.5 text-[11px] leading-snug text-[#6c5b4c]">
          The compact memory sheet the AI reads this turn — no long chat history.
        </p>
        <pre className="font-mono-code max-h-56 overflow-auto rounded-xl border border-[#d9c9ac] bg-[#f4ebd9] p-3 text-[11px] leading-relaxed text-[#33271d]">
          {JSON.stringify(
            {
              current_room: worldSlice.current_room,
              objects_here: worldSlice.objects_here,
              unexplored_exits: worldSlice.unexplored_exits,
              rooms_discovered_so_far: worldSlice.rooms_discovered_so_far,
              inventory: worldSlice.inventory,
              allowed_actions: worldSlice.allowed_actions,
            },
            null,
            2
          )}
        </pre>
      </section>

      {/* Belief Corrections */}
      <section className="tabletop-card rounded-2xl p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-[#2c221a]">Belief Corrections</h3>
          <span className="font-mono-code text-xs font-bold text-[#8c6239]">
            {corrections.length}
          </span>
        </div>
        <p className="mb-2.5 text-[11px] leading-snug text-[#6c5b4c]">
          Times reality contradicted the AI&apos;s guess and forced it to update its map.
        </p>
        {corrections.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#d9c9ac] bg-[#fbf6ec] px-3 py-2 text-xs text-[#7d6a56]">
            No contradictions reconciled yet. Unlock the door to watch{" "}
            <span className="font-mono-code">updater.py</span> self-correct live!
          </p>
        ) : (
          <ul ref={correctionsRef} className="flex flex-col gap-2">
            {corrections.map((c, i) => (
              <li
                key={`${i}-${c}`}
                className="flex items-start gap-2 rounded-xl border border-[#d98a2b]/50 bg-[#fdf0d6] px-3 py-2 text-xs font-semibold text-[#5c3d22]"
              >
                <LockOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#3b7a57]" />
                <span>{c}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Ghost Race Mini-Strip */}
      <section className="tabletop-card rounded-2xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-[#2c221a]">Ghost Race</h3>
          <span className="text-[11px] font-bold text-[#6c5b4c]">Target: {mockBaselineSteps} steps</span>
        </div>
        <div className="flex flex-col gap-3">
          <div>
            <div className="mb-1 flex items-center justify-between text-xs font-bold text-[#5c3d22]">
              <span className="flex items-center gap-1.5">
                <Ghost className="h-3.5 w-3.5 text-[#8c6239]" /> Mock Agent Ghost
              </span>
              <span className="font-mono-code">{mockBaselineSteps} steps</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-[#e8dac0]">
              <div
                className="h-full rounded-full bg-[#b99b76] transition-all duration-300"
                style={{ width: `${mockProgress}%` }}
              />
            </div>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between text-xs font-bold text-[#2c221a]">
              <span className="flex items-center gap-1.5">
                <Compass className="h-3.5 w-3.5 text-[#3b7a57]" /> Current Run
              </span>
              <span className="font-mono-code">Turn {step}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-[#e8dac0]">
              <div
                className="h-full rounded-full bg-[#3b7a57] transition-all duration-300"
                style={{ width: `${Math.max(4, currentProgress)}%` }}
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
