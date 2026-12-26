import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Drawer } from "@base-ui/react/drawer";
import {
  Compass,
  Play,
  Pause,
  StepForward,
  RotateCcw,
  RefreshCw,
  Send,
  Shield,
  Sparkles,
  Trophy,
  History,
  PanelRight,
  AlertTriangle,
  Bot,
  Hand,
} from "lucide-react";
import { DungeonMap } from "./components/DungeonMap";
import { InspectorPanel } from "./components/InspectorPanel";
import { ModelModal } from "./components/ModelModal";
import type {
  GameSnapshot,
  ModelsResponse,
  ReplayStep,
  ScoreRun,
  WorldModelData,
} from "./types";

type ActiveTab = "live" | "replay" | "scoreboard";

const PERSONA_OPTIONS = [
  { id: "knight", label: "Dramatic Knight" },
  { id: "classic", label: "Classic Explorer" },
  { id: "intern", label: "Nervous Intern" },
  { id: "speedrunner", label: "Sarcastic Speedrunner" },
];

function providerBadge(provider: string, modelsData: ModelsResponse | null): string {
  if (provider === "mock") return "Mock Agent";
  if (provider === "cloud") return `Cloud API`;
  const found = modelsData?.providers.find((p) => p.id === provider);
  return found ? `${found.label} • Local` : provider;
}

function buildReplayWorldModel(steps: ReplayStep[], idx: number): WorldModelData {
  const wm: WorldModelData = {
    objective: "Find the key, unlock the treasure room, and take the treasure.",
    current_room: "entrance",
    rooms: {
      entrance: { exits: { north: { to: null, locked: false } }, objects: [], visited: true },
    },
    doors: {},
    inventory: [],
    won: false,
    turns: idx + 1,
    corrections: [],
  };
  for (let i = 0; i <= idx && i < steps.length; i++) {
    const s = steps[i];
    const ws = s.world_slice_given_to_agent;
    const room = ws.current_room;
    wm.current_room = room;
    wm.rooms[room] = {
      exits: Object.fromEntries(
        Object.entries(ws.exits_here || {}).map(([d, info]) => [d, { to: null, locked: info.locked }])
      ),
      objects: ws.objects_here || [],
      visited: true,
    };
    if (s.action_taken === "take key" && !wm.inventory.includes("key")) wm.inventory.push("key");
    if (s.action_taken === "take treasure") {
      if (!wm.inventory.includes("treasure")) wm.inventory.push("treasure");
      wm.won = true;
    }
    if (s.action_taken === "unlock door") {
      if (wm.rooms["hallway"]?.exits?.["east"]) {
        wm.rooms["hallway"].exits["east"].locked = false;
      }
      wm.doors["hallway|treasure_room"] = { locked: false };
      wm.corrections.push("Door hallway/east: corrected locked=True -> False after unlock action");
    }
    if (s.game_response.includes("Hallway")) {
      wm.current_room = "hallway";
      wm.rooms["hallway"] = {
        exits: {
          south: { to: "entrance", locked: false },
          east: { to: "treasure_room", locked: wm.doors["hallway|treasure_room"]?.locked ?? true },
          west: { to: "storage_room", locked: false },
        },
        objects: [],
        visited: true,
      };
    } else if (s.game_response.includes("Storage Room")) {
      wm.current_room = "storage_room";
      wm.rooms["storage_room"] = { exits: { east: { to: "hallway", locked: false } }, objects: ["key"], visited: true };
    } else if (s.game_response.includes("Treasure Room")) {
      wm.current_room = "treasure_room";
      wm.rooms["treasure_room"] = { exits: { west: { to: "hallway", locked: false } }, objects: ["treasure"], visited: true };
    }
  }
  return wm;
}

export default function App() {
  const [tab, setTab] = useState<ActiveTab>("live");
  const [modelsData, setModelsData] = useState<ModelsResponse | null>(null);
  const [scanning, setScanning] = useState(false);
  const [modelModalOpen, setModelModalOpen] = useState(false);

  const [provider, setProvider] = useState("mock");
  const [model, setModel] = useState("Mock Agent");
  const [customBaseUrl, setCustomBaseUrl] = useState<string | undefined>(undefined);
  const [persona, setPersona] = useState("knight");

  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [takeover, setTakeover] = useState(false);
  const [hint, setHint] = useState("");
  const [pendingHint, setPendingHint] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Replay state
  const [replaySteps, setReplaySteps] = useState<ReplayStep[]>([]);
  const [replayIdx, setReplayIdx] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(false);

  // Scoreboard
  const [scoreboard, setScoreboard] = useState<ScoreRun[]>([]);

  const playTimer = useRef<number | null>(null);

  const fetchModels = useCallback(async (customUrl?: string) => {
    setScanning(true);
    try {
      const qs = customUrl ? `?custom_url=${encodeURIComponent(customUrl)}` : "";
      const res = await fetch(`/api/models${qs}`);
      const data: ModelsResponse = await res.json();
      setModelsData(data);
      return data;
    } catch {
      setErrorMsg("Backend server is unreachable. Start `python -m uvicorn server:app --port 8000`.");
      return null;
    } finally {
      setScanning(false);
    }
  }, []);

  const fetchScoreboard = useCallback(async () => {
    try {
      const res = await fetch("/api/scoreboard");
      const data = await res.json();
      setScoreboard(data.runs || []);
    } catch {
      // ignore
    }
  }, []);

  const startNewGame = useCallback(
    async (prov = provider, mod = model, per = persona) => {
      setPlaying(false);
      setErrorMsg(null);
      try {
        const res = await fetch("/api/game/new", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider: prov, model: mod, persona: per, max_steps: 25 }),
        });
        const snap: GameSnapshot = await res.json();
        setSnapshot(snap);
      } catch (err) {
        setErrorMsg(`Failed to start game: ${err}`);
      }
    },
    [provider, model, persona]
  );

  // Initial load
  useEffect(() => {
    (async () => {
      const data = await fetchModels();
      const chosenProv = data?.recommended_provider || "mock";
      const chosenModel = data?.recommended_model || "Mock Agent";
      setProvider(chosenProv);
      setModel(chosenModel);
      await startNewGame(chosenProv, chosenModel, "knight");
      await fetchScoreboard();
      try {
        const repRes = await fetch("/api/sample-replay");
        const repData = await repRes.json();
        setReplaySteps(repData.steps || []);
      } catch {
        // ignore
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const doStep = useCallback(async () => {
    if (busy || !snapshot || snapshot.won || snapshot.failed) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const useHint = pendingHint;
      setPendingHint(null);
      const res = await fetch("/api/game/step", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hint: useHint,
          persona,
          provider,
          model,
          base_url: customBaseUrl,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        throw new Error(body.detail || `HTTP ${res.status}`);
      }
      const next: GameSnapshot = await res.json();
      setSnapshot(next);
      if (next.won || next.failed) {
        setPlaying(false);
        fetchScoreboard();
      }
    } catch (err: any) {
      setPlaying(false);
      setErrorMsg(err?.message || "Step failed");
    } finally {
      setBusy(false);
    }
  }, [busy, snapshot, pendingHint, persona, provider, model, customBaseUrl, fetchScoreboard]);

  const doHumanAction = async (action: string) => {
    if (busy || !snapshot || snapshot.won || snapshot.failed) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/game/human-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const next: GameSnapshot = await res.json();
      setSnapshot(next);
      if (next.won || next.failed) {
        setPlaying(false);
        fetchScoreboard();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Action failed");
    } finally {
      setBusy(false);
    }
  };

  // Auto-play loop
  useEffect(() => {
    if (!playing || takeover || !snapshot || snapshot.won || snapshot.failed || busy) return;
    const delayMs = speed === 4 ? 320 : speed === 2 ? 650 : 1200;
    playTimer.current = window.setTimeout(() => {
      doStep();
    }, delayMs);
    return () => {
      if (playTimer.current) window.clearTimeout(playTimer.current);
    };
  }, [playing, takeover, snapshot, busy, speed, doStep]);

  // Replay loop
  useEffect(() => {
    if (!replayPlaying || replaySteps.length === 0) return;
    if (replayIdx >= replaySteps.length - 1) {
      setReplayPlaying(false);
      return;
    }
    const t = window.setTimeout(() => setReplayIdx((i) => Math.min(replaySteps.length - 1, i + 1)), 900);
    return () => window.clearTimeout(t);
  }, [replayPlaying, replayIdx, replaySteps.length]);

  const replayWorldModel = useMemo(
    () => (replaySteps.length ? buildReplayWorldModel(replaySteps, replayIdx) : null),
    [replaySteps, replayIdx]
  );

  const activeHistoryActor = snapshot?.history?.length
    ? snapshot.history[snapshot.history.length - 1].actor
    : "ai";

  const handleWhisperSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = hint.trim();
    if (!cleaned) return;
    setPendingHint(cleaned);
    setHint("");
    if (!playing && !busy) {
      // Optionally step right away if paused? Keep queued visibly!
    }
  };

  const handleSelectModel = (newProv: string, newModel: string, newBaseUrl?: string) => {
    setProvider(newProv);
    setModel(newModel);
    setCustomBaseUrl(newBaseUrl);
    startNewGame(newProv, newModel, persona);
  };

  const handleSaveCloud = async (cloudProv: string, baseUrl: string, cloudModel: string, apiKey: string) => {
    await fetch("/api/cloud/configure", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: cloudProv, base_url: baseUrl, model: cloudModel, api_key: apiKey }),
    });
    await fetchModels();
    setProvider("cloud");
    setModel(cloudModel);
    setCustomBaseUrl(undefined);
    await startNewGame("cloud", cloudModel, persona);
  };

  const isLocalOnline = provider !== "mock" && provider !== "cloud";

  return (
    <div className="min-h-screen px-4 py-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1440px]">
        {/* TOP HEADER */}
        <header className="tabletop-card mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 sm:px-5">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#8c6239]/40 bg-[#fdf0d6] text-[#8c6239] shadow-sm">
              <Compass className="h-5 w-5" strokeWidth={2.2} />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold leading-none tracking-tight text-[#2c221a]">
                Text World Agent
              </h1>
              <span className="text-[11px] font-bold text-[#6c5b4c]">
                Cozy Tabletop Dungeon
              </span>
            </div>
          </div>

          {/* Model Switcher Pill */}
          <div className="flex flex-wrap items-center gap-2 rounded-full border border-[#d9c9ac] bg-[#f2e8d5]/80 px-2.5 py-1.5">
            <button
              onClick={() => setModelModalOpen(true)}
              className="flex items-center gap-2 rounded-full px-2 py-0.5 text-xs font-extrabold text-[#2c221a] hover:bg-[#e8dac0]"
              title="Switch LLM provider or model"
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  provider === "mock"
                    ? "bg-[#3b7a57]"
                    : isLocalOnline
                    ? "bg-[#3b7a57] animate-pulse"
                    : "bg-[#d98a2b]"
                }`}
              />
              <span>{providerBadge(provider, modelsData)}</span>
              <span className="rounded-md bg-[#fffcf5] px-2 py-0.5 font-mono-code text-[11px] text-[#5c3d22] shadow-sm">
                {model}
              </span>
            </button>

            <button
              onClick={() => fetchModels()}
              disabled={scanning}
              title="Re-scan local LLM runtimes"
              className="rounded-full p-1 text-[#6c5b4c] hover:bg-[#e8dac0] hover:text-[#2c221a]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
            </button>

            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${
                snapshot?.assisted
                  ? "bg-[#fdf0d6] text-[#9b5b10] ring-1 ring-[#d98a2b]/50"
                  : "bg-[#e3f0e7] text-[#3b7a57] ring-1 ring-[#3b7a57]/30"
              }`}
            >
              {snapshot?.assisted ? "Assisted" : "Pure Run"}
            </span>
          </div>

          {/* Tabs + Persona */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center rounded-full border border-[#d9c9ac] bg-[#f2e8d5] p-1">
              {(
                [
                  { id: "live", label: "Live Game", icon: Compass },
                  { id: "replay", label: "Replay", icon: History },
                  { id: "scoreboard", label: "Scoreboard", icon: Trophy },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={`relative flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold transition ${
                    tab === id ? "text-[#fbf6ec]" : "text-[#5c3d22] hover:text-[#2c221a]"
                  }`}
                >
                  {tab === id && (
                    <motion.span
                      layoutId="active-nav-pill"
                      transition={{ type: "spring", stiffness: 380, damping: 28 }}
                      className="absolute inset-0 rounded-full bg-[#3b7a57]"
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10">{label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 rounded-full border border-[#d9c9ac] bg-[#fdf0d6] px-3 py-1.5 text-xs font-extrabold text-[#5c3d22]">
              <Shield className="h-3.5 w-3.5 text-[#8c6239]" />
              <select
                value={persona}
                onChange={(e) => setPersona(e.target.value)}
                aria-label="Explorer Persona"
                className="bg-transparent text-xs font-extrabold text-[#5c3d22] focus:outline-none"
              >
                {PERSONA_OPTIONS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Mobile Inspector Drawer trigger */}
            {snapshot && tab === "live" && (
              <Drawer.Root>
                <Drawer.Trigger className="inline-flex items-center gap-1 rounded-full border border-[#d9c9ac] bg-[#fffcf5] px-3 py-1.5 text-xs font-extrabold text-[#2c221a] lg:hidden">
                  <PanelRight className="h-3.5 w-3.5" />
                  Inspector
                </Drawer.Trigger>
                <Drawer.Portal>
                  <Drawer.Backdrop className="fixed inset-0 z-40 bg-[#2c221a]/40" />
                  <Drawer.Viewport className="fixed inset-x-0 bottom-0 z-50 flex justify-center">
                    <Drawer.Popup className="max-h-[82vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t-2 border-[#d9c9ac] bg-[#fbf6ec] p-5 shadow-2xl">
                      <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-[#cbb896]" />
                      <InspectorPanel
                        worldModel={snapshot.world_model}
                        worldSlice={snapshot.world_slice}
                        step={snapshot.step}
                        maxSteps={snapshot.max_steps}
                      />
                    </Drawer.Popup>
                  </Drawer.Viewport>
                </Drawer.Portal>
              </Drawer.Root>
            )}
          </div>
        </header>

        {/* Error toast */}
        <AnimatePresence>
          {errorMsg && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-[#c84b31]/40 bg-[#f9e3dd] px-4 py-2.5 text-xs font-bold text-[#7c2716]"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {errorMsg}
              </span>
              <button
                onClick={() => setErrorMsg(null)}
                className="rounded-md bg-[#fffcf5]/70 px-2 py-0.5 text-[11px]"
              >
                Dismiss
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* MAIN CONTENT */}
        <AnimatePresence mode="wait">
          {tab === "live" && snapshot && (
            <motion.main
              key="live"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_350px]"
            >
              {/* Left Stage */}
              <div className="flex flex-col gap-4">
                <DungeonMap
                  worldModel={snapshot.world_model}
                  thought={snapshot.last_reason}
                  actor={activeHistoryActor}
                  won={snapshot.won}
                  lastAction={snapshot.last_action}
                />

                {/* Tabletop Control Bar */}
                <div className="tabletop-card flex flex-col gap-3 rounded-2xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {/* Playback */}
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setTakeover(false);
                          setPlaying((p) => !p);
                        }}
                        disabled={snapshot.won || snapshot.failed}
                        className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-[#3b7a57] px-4 py-2 text-xs font-extrabold text-[#fbf6ec] shadow-[0_2px_0_#244c36] hover:bg-[#316849] disabled:opacity-50"
                      >
                        {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        {playing ? "Pause" : "Play"}
                      </button>

                      <button
                        onClick={() => doStep()}
                        disabled={busy || snapshot.won || snapshot.failed}
                        className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-[#d9c9ac] bg-[#f2e8d5] px-3 py-2 text-xs font-extrabold text-[#2c221a] hover:bg-[#e8dac0] disabled:opacity-50"
                      >
                        <StepForward className="h-4 w-4" />
                        Step
                      </button>

                      <button
                        onClick={() => startNewGame()}
                        className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-[#d9c9ac] bg-[#fffcf5] px-3 py-2 text-xs font-extrabold text-[#5c3d22] hover:bg-[#f2e8d5]"
                        title="Reset run"
                      >
                        <RotateCcw className="h-4 w-4" />
                        Reset
                      </button>

                      {/* Speed */}
                      <div className="ml-1 flex items-center rounded-lg border border-[#d9c9ac] bg-[#fbf6ec] p-0.5">
                        {([1, 2, 4] as const).map((s) => (
                          <button
                            key={s}
                            onClick={() => setSpeed(s)}
                            className={`rounded-md px-2 py-1 text-[11px] font-extrabold ${
                              speed === s
                                ? "bg-[#8c6239] text-[#fbf6ec]"
                                : "text-[#6c5b4c] hover:text-[#2c221a]"
                            }`}
                          >
                            {s}x
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Tag-Team Takeover Toggle */}
                    <button
                      onClick={() => {
                        setPlaying(false);
                        setTakeover((t) => !t);
                      }}
                      className={`tactile-btn inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-extrabold ${
                        takeover
                          ? "border-[#3b7a57] bg-[#e3f0e7] text-[#235238]"
                          : "border-[#d9c9ac] bg-[#fbf6ec] text-[#5c3d22] hover:bg-[#f2e8d5]"
                      }`}
                    >
                      {takeover ? <Hand className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
                      Tag-Team Takeover: {takeover ? "ON" : "OFF"}
                    </button>
                  </div>

                  {/* Quick action pills + Whisper Hint */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e8dac0] pt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {snapshot.world_slice.allowed_actions.map((act) => (
                        <button
                          key={act}
                          disabled={busy || snapshot.won || snapshot.failed}
                          onClick={() => {
                            setTakeover(true);
                            setPlaying(false);
                            doHumanAction(act);
                          }}
                          className="tactile-btn rounded-lg border border-[#d9c9ac] bg-[#fffcf5] px-2.5 py-1 font-mono-code text-[11px] font-semibold text-[#3c2f23] hover:border-[#8c6239] hover:bg-[#fdf0d6] disabled:opacity-40"
                        >
                          {act}
                        </button>
                      ))}
                    </div>

                    <form onSubmit={handleWhisperSubmit} className="flex min-w-[230px] flex-1 max-w-sm items-center gap-1.5">
                      <input
                        value={hint}
                        onChange={(e) => setHint(e.target.value)}
                        placeholder="Whisper a hint (Co-op)..."
                        className="w-full rounded-xl border border-[#d9c9ac] bg-[#fffcf5] px-3 py-1.5 text-xs text-[#2c221a] placeholder:text-[#9c8c7b] focus:border-[#8c6239] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="rounded-xl bg-[#d98a2b] p-2 text-[#fbf6ec] hover:bg-[#be7721]"
                        title="Queue hint for next AI turn"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  </div>

                  {pendingHint && (
                    <div className="flex items-center gap-2 rounded-lg bg-[#fdf0d6] px-3 py-1.5 text-xs font-bold text-[#6e4826]">
                      <Sparkles className="h-3.5 w-3.5 text-[#d98a2b]" />
                      Hint queued for next AI turn: "{pendingHint}" (marks run as Assisted)
                    </div>
                  )}

                  {snapshot.last_response && (
                    <p className="rounded-xl bg-[#f2e8d5]/65 px-3 py-2 text-xs font-semibold text-[#5c3d22]">
                      <span className="font-extrabold text-[#8c6239]">Game: </span>
                      {snapshot.last_response}
                    </p>
                  )}
                </div>
              </div>

              {/* Right Inspector */}
              <aside className="hidden lg:block">
                <InspectorPanel
                  worldModel={snapshot.world_model}
                  worldSlice={snapshot.world_slice}
                  step={snapshot.step}
                  maxSteps={snapshot.max_steps}
                />
              </aside>
            </motion.main>
          )}

          {tab === "replay" && replayWorldModel && replaySteps.length > 0 && (
            <motion.main
              key="replay"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_350px]"
            >
              <div className="flex flex-col gap-4">
                <DungeonMap
                  worldModel={replayWorldModel}
                  thought={replaySteps[replayIdx].model_reason || replaySteps[replayIdx].game_response}
                  actor="ai"
                  won={replayWorldModel.won}
                  lastAction={replaySteps[replayIdx].action_taken}
                />
                <div className="tabletop-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setReplayPlaying((p) => !p)}
                      className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-[#3b7a57] px-4 py-2 text-xs font-extrabold text-[#fbf6ec]"
                    >
                      {replayPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                      {replayPlaying ? "Pause Replay" : "Auto Replay"}
                    </button>
                    <button
                      onClick={() => setReplayIdx((i) => Math.max(0, i - 1))}
                      className="rounded-xl border border-[#d9c9ac] bg-[#f2e8d5] px-3 py-2 text-xs font-extrabold text-[#2c221a]"
                    >
                      Prev
                    </button>
                    <button
                      onClick={() => setReplayIdx((i) => Math.min(replaySteps.length - 1, i + 1))}
                      className="rounded-xl border border-[#d9c9ac] bg-[#f2e8d5] px-3 py-2 text-xs font-extrabold text-[#2c221a]"
                    >
                      Next
                    </button>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[#5c3d22]">
                    <span>Sample Log (`sample_logs/transcript.jsonl`)</span>
                    <span className="rounded-full bg-[#fdf0d6] px-2.5 py-0.5 font-mono-code">
                      Step {replayIdx + 1} / {replaySteps.length}
                    </span>
                  </div>
                </div>
              </div>

              <aside>
                <InspectorPanel
                  worldModel={replayWorldModel}
                  worldSlice={replaySteps[replayIdx].world_slice_given_to_agent}
                  step={replayIdx + 1}
                  maxSteps={replaySteps.length}
                />
              </aside>
            </motion.main>
          )}

          {tab === "scoreboard" && (
            <motion.main
              key="scoreboard"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              className="tabletop-card rounded-2xl p-6"
            >
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#2c221a]">
                    Explorer Scoreboard
                  </h2>
                  <p className="text-sm text-[#6c5b4c]">
                    Compare completed runs against the 7-step Mock Agent baseline.
                  </p>
                </div>
                <button
                  onClick={fetchScoreboard}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#d9c9ac] bg-[#f2e8d5] px-3 py-1.5 text-xs font-extrabold text-[#2c221a]"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#d9c9ac] text-xs font-extrabold uppercase tracking-wider text-[#6c5b4c]">
                      <th className="py-2.5 pr-4">Model</th>
                      <th className="py-2.5 pr-4">Provider</th>
                      <th className="py-2.5 pr-4">Steps</th>
                      <th className="py-2.5 pr-4">Duration</th>
                      <th className="py-2.5 pr-4">Fallbacks</th>
                      <th className="py-2.5 pr-4">Mode</th>
                      <th className="py-2.5">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scoreboard.map((r) => (
                      <tr key={r.id} className="border-b border-[#e8dac0]/70 text-xs font-bold text-[#2c221a]">
                        <td className="py-3 pr-4 font-mono-code">{r.model}</td>
                        <td className="py-3 pr-4">{r.provider}</td>
                        <td className="py-3 pr-4 font-mono-code">{r.steps}</td>
                        <td className="py-3 pr-4 font-mono-code">{r.duration_s}s</td>
                        <td className="py-3 pr-4 font-mono-code">{r.fallbacks}</td>
                        <td className="py-3 pr-4">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                              r.assisted
                                ? "bg-[#fdf0d6] text-[#9b5b10]"
                                : "bg-[#e3f0e7] text-[#3b7a57]"
                            }`}
                          >
                            {r.assisted ? "Assisted" : "Pure Run"}
                          </span>
                        </td>
                        <td className="py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                              r.won
                                ? "bg-[#3b7a57] text-[#fbf6ec]"
                                : "bg-[#f9e3dd] text-[#c84b31]"
                            }`}
                          >
                            {r.won ? "Won" : "Incomplete"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </motion.main>
          )}
        </AnimatePresence>
      </div>

      <ModelModal
        open={modelModalOpen}
        onClose={() => setModelModalOpen(false)}
        modelsData={modelsData}
        scanning={scanning}
        activeProvider={provider}
        activeModel={model}
        onRescan={(url) => fetchModels(url)}
        onSelect={handleSelectModel}
        onSaveCloud={handleSaveCloud}
      />
    </div>
  );
}
