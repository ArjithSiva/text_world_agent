import { motion } from "motion/react";
import { Compass, Users, ScrollText, Grid3x3, ArrowRight, Clock } from "lucide-react";

interface GameShelfProps {
  activeGameId: string;
  onSelectGame: (gameId: string) => void;
}

const SHELF_CARDS = [
  {
    id: "classic_dungeon",
    title: "Classic Dungeon",
    badge: "Solo / Tag-Team",
    badgeStyle: "bg-[#e3f0e7] text-[#3b7a57] ring-1 ring-[#3b7a57]/30",
    description:
      "The original 4-room CLI pipeline wrapped live with Fog of War, replay logs, takeover controls, and Belief Corrections.",
    icon: Compass,
    iconBg: "bg-[#fdf0d6] text-[#8c6239]",
    playable: true,
  },
  {
    id: "twin_explorers",
    title: "Twin Explorers: Pressure-Plate Vault",
    badge: "True Co-Op",
    badgeStyle: "bg-[#fdf0d6] text-[#9b5b10] ring-1 ring-[#d98a2b]/50",
    description:
      "6-room tabletop dungeon! You play the Scout (hold pressure plates & ping fog) while the AI Locksmith fetches the key & unlocks the Vault.",
    icon: Users,
    iconBg: "bg-[#e3f0e7] text-[#3b7a57]",
    playable: true,
  },
  {
    id: "parchment_spymaster",
    title: "Parchment Spymaster",
    badge: "Co-Op Deduction",
    badgeStyle: "bg-[#e3f0e7] text-[#3b7a57] ring-1 ring-[#3b7a57]/30",
    description:
      "4×4 cozy fantasy word grid with wax-seal reveals and Role Swap — give clues or guess parchment cards with your AI teammate.",
    icon: ScrollText,
    iconBg: "bg-[#fdf0d6] text-[#8c6239]",
    playable: true,
  },
  {
    id: "mimic_relic_grid",
    title: "Mimic & Relic Grid",
    badge: "Vs. AI / Co-Op",
    badgeStyle: "bg-[#f9e3dd] text-[#a03d29] ring-1 ring-[#c84b31]/30",
    description:
      "5×5 carved wooden grid hiding Golden Relics and sneaky Mimics with proximity clues and a live AI belief grid.",
    icon: Grid3x3,
    iconBg: "bg-[#f9e3dd] text-[#c84b31]",
    playable: true,
  },
];

export function GameShelf({ activeGameId, onSelectGame }: GameShelfProps) {
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-3xl font-bold tracking-tight text-[#2c221a]">
            Tabletop AI Game Shelf
          </h2>
          <p className="text-sm font-semibold text-[#6c5b4c]">
            All games share your active model, persona, World Slice inspector, and Belief Corrections log.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-2">
        {SHELF_CARDS.map((card, idx) => {
          const Icon = card.icon;
          const isCurrent = card.playable && activeGameId === card.id;
          return (
            <motion.div
              key={card.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.05, type: "spring", stiffness: 320, damping: 26 }}
              className={`tabletop-card relative flex flex-col justify-between rounded-2xl p-4 transition sm:p-6 ${
                card.playable
                  ? "hover:-translate-y-0.5 hover:border-[#8c6239]"
                  : "opacity-80"
              } ${isCurrent ? "ring-2 ring-[#3b7a57]/60" : ""}`}
            >
              <div>
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div className={`flex h-12 w-12 items-center justify-center rounded-2xl border border-[#d9c9ac] shadow-sm ${card.iconBg}`}>
                    <Icon className="h-6 w-6" strokeWidth={2.1} />
                  </div>
                  <span className={`rounded-full px-3 py-1 text-[11px] font-extrabold ${card.badgeStyle}`}>
                    {card.badge}
                  </span>
                </div>

                <h3 className="font-display text-xl font-bold text-[#2c221a]">{card.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#6c5b4c]">{card.description}</p>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-[#e8dac0] pt-4">
                {card.playable ? (
                  <>
                    <span className="text-xs font-bold text-[#3b7a57]">
                      {isCurrent ? "Currently Loaded" : "Mock Agent + Live LLMs Ready"}
                    </span>
                    <button
                      onClick={() => onSelectGame(card.id)}
                      className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-[#3b7a57] px-4 py-2 text-xs font-extrabold text-[#fbf6ec] shadow-[0_2px_0_#244c36] hover:bg-[#316849]"
                    >
                      Play <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#8c6239]">
                    <Clock className="h-3.5 w-3.5" /> Coming next on the shelf
                  </span>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}
