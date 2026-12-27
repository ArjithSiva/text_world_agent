import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useAutoAnimate } from "@formkit/auto-animate/react";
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
  LayoutGrid,
  AlertTriangle,
  Bot,
  Hand,
  User,
  LockOpen,
  HelpCircle,
} from "lucide-react";
import { DungeonMap } from "./components/DungeonMap";
import { TwinDungeonBoard } from "./components/TwinDungeonBoard";
import { SpymasterBoard } from "./components/SpymasterBoard";
import { MimicGridBoard } from "./components/MimicGridBoard";
import { ParchmentSelect } from "./components/ParchmentSelect";
import { GameShelf } from "./components/GameShelf";
import { InspectorPanel } from "./components/InspectorPanel";
import { MissionStrip } from "./components/MissionStrip";
import { GuideModal } from "./components/GuideModal";
import { ModelModal, type BrowserDirectConfig } from "./components/ModelModal";
import type {
  GameSnapshot,
  MimicState,
  ModelsResponse,
  ReplayStep,
  ScoreRun,
  SpymasterState,
  TwinState,
  WorldModelData,
} from "./types";

type ActiveTab = "shelf" | "live" | "replay" | "scoreboard";

const PERSONA_OPTIONS = [
  { id: "knight", label: "Dramatic Knight" },
  { id: "classic", label: "Classic Explorer" },
  { id: "intern", label: "Nervous Intern" },
  { id: "speedrunner", label: "Sarcastic Speedrunner" },
];

function getSessionId(): string {
  try {
    let sid = sessionStorage.getItem("twa_session_id");
    if (!sid) {
      sid = `s_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      sessionStorage.setItem("twa_session_id", sid);
    }
    return sid;
  } catch {
    return "local-default";
  }
}

function providerBadge(provider: string, modelsData: ModelsResponse | null): string {
  if (provider === "mock") return "Local Script";
  if (provider === "hosted_demo") return "Hosted Demo";
  if (provider === "browser_direct") return "My PC • Direct";
  if (provider === "cloud") return "Cloud API";
  const found = modelsData?.providers.find((p) => p.id === provider);
  return found ? `${found.label} • Local` : provider;
}

function buildReplayWorldModel(steps: ReplayStep[], idx: number): WorldModelData {
  const wm: WorldModelData = {
    objective: "Find the key, unlock the treasure room, and take the treasure.",
    current_room: "entrance",
    rooms: { entrance: { exits: { north: { to: null, locked: false } }, objects: [], visited: true } },
    doors: {},
    inventory: [],
    won: false,
    turns: idx + 1,
    corrections: [],
  };
  for (let i = 0; i <= idx && i < steps.length; i++) {
    const s = steps[i];
    const ws = s.world_slice_given_to_agent;
    wm.current_room = ws.current_room;
    wm.rooms[ws.current_room] = {
      exits: Object.fromEntries(Object.entries(ws.exits_here || {}).map(([d, info]) => [d, { to: null, locked: info.locked }])),
      objects: ws.objects_here || [],
      visited: true,
    };
    if (s.action_taken === "take key" && !wm.inventory.includes("key")) wm.inventory.push("key");
    if (s.action_taken === "take treasure") {
      if (!wm.inventory.includes("treasure")) wm.inventory.push("treasure");
      wm.won = true;
    }
    if (s.action_taken === "unlock door") {
      if (wm.rooms["hallway"]?.exits?.["east"]) wm.rooms["hallway"].exits["east"].locked = false;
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
  const [tab, setTab] = useState<ActiveTab>("shelf");
  const [activeGameId, setActiveGameId] = useState<string>("twin_explorers");

  const [modelsData, setModelsData] = useState<ModelsResponse | null>(null);
  const [scanning, setScanning] = useState(false);
  const [modelModalOpen, setModelModalOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const [provider, setProvider] = useState("mock");
  const [model, setModel] = useState("Mock Agent");
  const [customBaseUrl, setCustomBaseUrl] = useState<string | undefined>(undefined);
  const [cloudProvider, setCloudProvider] = useState<string>("openai");
  const [browserDirect, setBrowserDirect] = useState<BrowserDirectConfig | null>(null);
  const [persona, setPersona] = useState("knight");
  const sessionId = useMemo(() => getSessionId(), []);
  const sessionHeaders = useMemo(() => ({ "X-Session-Id": sessionId }), [sessionId]);

  const [classicSnap, setClassicSnap] = useState<GameSnapshot | null>(null);
  const [twinSnap, setTwinSnap] = useState<TwinState | null>(null);
  const [spySnap, setSpySnap] = useState<SpymasterState | null>(null);
  const [mimicSnap, setMimicSnap] = useState<MimicState | null>(null);

  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [takeover, setTakeover] = useState(false);
  const [hint, setHint] = useState("");
  const [pendingHint, setPendingHint] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [replaySteps, setReplaySteps] = useState<ReplayStep[]>([]);
  const [replayIdx, setReplayIdx] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(false);

  const [scoreboard, setScoreboard] = useState<ScoreRun[]>([]);
  const [scoreFilter, setScoreFilter] = useState<string>("all");

  const [twinCorrRef] = useAutoAnimate<HTMLUListElement>();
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

  const fetchScoreboard = useCallback(async (gid = scoreFilter) => {
    try {
      const qs = gid && gid !== "all" ? `?game_id=${encodeURIComponent(gid)}` : "";
      const res = await fetch(`/api/scoreboard${qs}`);
      const data = await res.json();
      setScoreboard(data.runs || []);
    } catch {
      // ignore
    }
  }, [scoreFilter]);

  const startNewGame = useCallback(
    async (gameId = activeGameId, prov = provider, mod = model, per = persona, options: Record<string, unknown> = {}) => {
      setPlaying(false);
      setErrorMsg(null);
      try {
        const res = await fetch(`/api/games/${gameId}/new`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...sessionHeaders },
          body: JSON.stringify({ provider: prov, model: mod, persona: per, max_steps: gameId === "twin_explorers" ? 30 : 25, options }),
        });
        const snap = await res.json();
        if (gameId === "classic_dungeon") setClassicSnap(snap);
        if (gameId === "twin_explorers") setTwinSnap(snap);
        if (gameId === "parchment_spymaster") setSpySnap(snap);
        if (gameId === "mimic_relic_grid") setMimicSnap(snap);
      } catch (err) {
        setErrorMsg(`Failed to start game: ${err}`);
      }
    },
    [activeGameId, provider, model, persona, sessionHeaders]
  );

  // Initial load
  useEffect(() => {
    (async () => {
      const data = await fetchModels();
      const chosenProv = data?.recommended_provider || "mock";
      const chosenModel = data?.recommended_model || "Mock Agent";
      setProvider(chosenProv);
      setModel(chosenModel);
      await startNewGame("classic_dungeon", chosenProv, chosenModel, "knight");
      await startNewGame("twin_explorers", chosenProv, chosenModel, "knight");
      await startNewGame("parchment_spymaster", chosenProv, chosenModel, "knight");
      await startNewGame("mimic_relic_grid", chosenProv, chosenModel, "knight");
      await fetchScoreboard("all");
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

  const currentSnap =
    activeGameId === "twin_explorers"
      ? twinSnap
      : activeGameId === "parchment_spymaster"
      ? spySnap
      : activeGameId === "mimic_relic_grid"
      ? mimicSnap
      : classicSnap;

  const doStepAI = useCallback(async () => {
    if (busy || !currentSnap || currentSnap.won || currentSnap.failed) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const useHint = pendingHint;
      setPendingHint(null);

      // Browser-Direct Local PC mode: fetch prompt context -> call 127.0.0.1 directly -> send chosen action back
      if (provider === "browser_direct" && browserDirect) {
        const ctxRes = await fetch(
          `/api/games/${activeGameId}/prompt-context?persona=${encodeURIComponent(persona)}${
            useHint ? `&hint=${encodeURIComponent(useHint)}` : ""
          }`,
          { headers: sessionHeaders }
        );
        const ctx = await ctxRes.json();
        const endpoint =
          browserDirect.kind === "ollama"
            ? `${browserDirect.baseUrl}/api/chat`
            : `${browserDirect.baseUrl}/v1/chat/completions`;
        const payload =
          browserDirect.kind === "ollama"
            ? {
                model: browserDirect.model,
                messages: [
                  { role: "system", content: ctx.system_prompt },
                  { role: "user", content: ctx.user_prompt },
                ],
                stream: false,
                options: { temperature: 0.25 },
              }
            : {
                model: browserDirect.model,
                messages: [
                  { role: "system", content: ctx.system_prompt },
                  { role: "user", content: ctx.user_prompt },
                ],
                temperature: 0.25,
              };
        const llmRes = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!llmRes.ok) throw new Error(`Local PC returned HTTP ${llmRes.status}`);
        const llmJson = await llmRes.json();
        const rawText: string =
          browserDirect.kind === "ollama"
            ? llmJson.message?.content || ""
            : llmJson.choices?.[0]?.message?.content || "";
        let action = "";
        let reason = "";
        let rawFallback = false;
        try {
          const m = rawText.match(/\{[\s\S]*\}/);
          const parsed = JSON.parse(m ? m[0] : rawText);
          action = String(parsed.action || "");
          reason = String(parsed.reason || "");
        } catch {
          rawFallback = true;
          reason = "[fallback: could not parse JSON from Browser-Direct model]";
        }
        const applyRes = await fetch(`/api/games/${activeGameId}/apply-external-decision`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...sessionHeaders },
          body: JSON.stringify({ action, reason, persona, model: browserDirect.model, hint: useHint, raw_fallback: rawFallback }),
        });
        const next = await applyRes.json();
        if (activeGameId === "classic_dungeon") setClassicSnap(next);
        else if (activeGameId === "twin_explorers") setTwinSnap(next);
        else if (activeGameId === "parchment_spymaster") setSpySnap(next);
        else setMimicSnap(next);
        if (next.won || next.failed) {
          setPlaying(false);
          fetchScoreboard();
        }
        return;
      }

      const apiKey = provider === "cloud" ? sessionStorage.getItem("twa_cloud_key") || undefined : undefined;
      const res = await fetch(`/api/games/${activeGameId}/step-ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...sessionHeaders },
        body: JSON.stringify({
          hint: useHint,
          persona,
          provider,
          model,
          base_url: customBaseUrl,
          api_key: apiKey,
          cloud_provider: provider === "cloud" ? cloudProvider : undefined,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        throw new Error(body.detail || `HTTP ${res.status}`);
      }
      const next = await res.json();
      if (activeGameId === "classic_dungeon") setClassicSnap(next);
      else if (activeGameId === "twin_explorers") setTwinSnap(next);
      else if (activeGameId === "parchment_spymaster") setSpySnap(next);
      else setMimicSnap(next);
      if (next.won || next.failed) {
        setPlaying(false);
        fetchScoreboard();
      }
    } catch (err: any) {
      setPlaying(false);
      setErrorMsg(err?.message || "AI step failed");
    } finally {
      setBusy(false);
    }
  }, [busy, currentSnap, activeGameId, pendingHint, persona, provider, model, customBaseUrl, fetchScoreboard]);

  const doHumanMove = async (payload: Record<string, unknown>) => {
    if (busy || !currentSnap || currentSnap.won || currentSnap.failed) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/games/${activeGameId}/step-human`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...sessionHeaders },
        body: JSON.stringify(payload),
      });
      const next = await res.json();
      if (activeGameId === "classic_dungeon") setClassicSnap(next);
      else if (activeGameId === "twin_explorers") setTwinSnap(next);
      else if (activeGameId === "parchment_spymaster") setSpySnap(next);
      else setMimicSnap(next);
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

  useEffect(() => {
    if (tab !== "live" || !playing || takeover || !currentSnap || currentSnap.won || currentSnap.failed || busy) return;
    const delayMs = speed === 4 ? 320 : speed === 2 ? 650 : 1150;
    playTimer.current = window.setTimeout(() => doStepAI(), delayMs);
    return () => {
      if (playTimer.current) window.clearTimeout(playTimer.current);
    };
  }, [tab, playing, takeover, currentSnap, busy, speed, doStepAI]);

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

  const handleLaunchGame = (gameId: string) => {
    setActiveGameId(gameId);
    setPlaying(false);
    setTakeover(false);
    setTab("live");
  };

  const handleSelectModel = (newProv: string, newModel: string, newBaseUrl?: string) => {
    setProvider(newProv);
    setModel(newModel);
    setCustomBaseUrl(newBaseUrl);
    startNewGame(activeGameId, newProv, newModel, persona);
  };

  const handleSaveCloud = (cloudProv: string, baseUrl: string, cloudModel: string, apiKey: string) => {
    try {
      sessionStorage.setItem("twa_cloud_key", apiKey);
    } catch {
      // ignore storage errors
    }
    setCloudProvider(cloudProv);
    setProvider("cloud");
    setModel(cloudModel);
    setCustomBaseUrl(baseUrl || undefined);
    setBrowserDirect(null);
    startNewGame(activeGameId, "cloud", cloudModel, persona);
  };

  const handleConnectBrowserDirect = (cfg: BrowserDirectConfig) => {
    setBrowserDirect(cfg);
    setProvider("browser_direct");
    setModel(cfg.model);
    setCustomBaseUrl(undefined);
    startNewGame(activeGameId, "browser_direct", cfg.model, persona);
  };

  const isLocalOnline = provider !== "mock" && provider !== "cloud";
  const activeActor = classicSnap?.history?.length
    ? classicSnap.history[classicSnap.history.length - 1].actor
    : "ai";

  return (
    <div className="min-h-screen overflow-x-hidden px-3 py-3 sm:px-6 sm:py-4 lg:px-8">
      <div className="mx-auto max-w-[1440px]">
        {/* HEADER */}
        <header className="tabletop-card mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl px-3 py-2.5 sm:mb-5 sm:gap-3 sm:px-5 sm:py-3">
          <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
            <button
              onClick={() => setTab("shelf")}
              className="flex items-center gap-2 text-left sm:gap-2.5"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#8c6239]/40 bg-[#fdf0d6] text-[#8c6239] shadow-sm sm:h-10 sm:w-10">
                <Compass className="h-4.5 w-4.5 sm:h-5 sm:w-5" strokeWidth={2.2} />
              </div>
              <div>
                <h1 className="font-display text-lg font-bold leading-none tracking-tight text-[#2c221a] sm:text-xl">
                  Text World Agent
                </h1>
                <span className="text-[10px] font-bold text-[#6c5b4c] sm:text-[11px]">
                  Tabletop AI Game Shelf
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              aria-label="How Text World Agent Works"
              title="How Text World Agent Works"
              className="tactile-btn inline-flex items-center gap-1 rounded-full border border-[#d9c9ac] bg-[#fdf0d6] px-2.5 py-1.5 text-xs font-extrabold text-[#5c3d22] hover:bg-[#f3eada] sm:hidden"
            >
              <HelpCircle className="h-3.5 w-3.5 text-[#8c6239]" />
              <span>Guide</span>
            </button>
          </div>

          {/* Shared Model Switcher */}
          <div className="flex flex-wrap items-center gap-2 rounded-full border border-[#d9c9ac] bg-[#f2e8d5]/80 px-2.5 py-1.5">
            <button
              onClick={() => setModelModalOpen(true)}
              className="flex items-center gap-2 rounded-full px-2 py-0.5 text-xs font-extrabold text-[#2c221a] hover:bg-[#e8dac0]"
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  provider === "mock" || isLocalOnline ? "bg-[#3b7a57]" : "bg-[#d98a2b]"
                } ${isLocalOnline ? "animate-pulse" : ""}`}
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
            {currentSnap && (currentSnap.fallbacks ?? 0) > 0 && (
              <span className="rounded-full bg-[#f9e3dd] px-2 py-0.5 text-[10px] font-extrabold text-[#c84b31]">
                Fallback ×{currentSnap.fallbacks}
              </span>
            )}
            <span
              title={
                activeGameId === "twin_explorers" && tab === "live"
                  ? "Lets you whisper hints to guide the AI explorer"
                  : currentSnap?.assisted
                  ? "Human hints or takeover used during this run"
                  : "AI is playing independently without hints"
              }
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide whitespace-nowrap ${
                activeGameId === "twin_explorers"
                  ? "bg-[#fdf0d6] text-[#9b5b10] ring-1 ring-[#d98a2b]/50"
                  : currentSnap?.assisted
                  ? "bg-[#fdf0d6] text-[#9b5b10] ring-1 ring-[#d98a2b]/50"
                  : "bg-[#e3f0e7] text-[#3b7a57] ring-1 ring-[#3b7a57]/30"
              }`}
            >
              {activeGameId === "twin_explorers" && tab === "live"
                ? "True Co-Op"
                : currentSnap?.assisted
                ? "Assisted"
                : "Pure Run"}
            </span>
          </div>

          {/* Nav Tabs + Persona + Guide */}
          <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end sm:gap-2.5">
            <div className="no-scrollbar flex max-w-full items-center overflow-x-auto rounded-full border border-[#d9c9ac] bg-[#f2e8d5] p-1">
              {(
                [
                  { id: "shelf", label: "Game Shelf", short: "Shelf", icon: LayoutGrid },
                  { id: "live", label: "Play", short: "Play", icon: Compass },
                  { id: "replay", label: "Replay", short: "Replay", icon: History },
                  { id: "scoreboard", label: "Scoreboard", short: "Scores", icon: Trophy },
                ] as const
              ).map(({ id, label, short, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => {
                    setTab(id);
                    if (id === "scoreboard") fetchScoreboard();
                  }}
                  className={`relative flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap transition sm:gap-1.5 sm:px-3 sm:text-xs ${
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
                  <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
                  <span className="relative z-10 sm:hidden">{short}</span>
                  <span className="relative z-10 hidden sm:inline">{label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div title="Changes voice and commentary only — not rules or intelligence">
                <ParchmentSelect
                  value={persona}
                  onChange={setPersona}
                  options={PERSONA_OPTIONS.map((p) => ({ value: p.id, label: p.label }))}
                  ariaLabel="Explorer Persona — Changes voice and commentary only, not rules or intelligence"
                  variant="pill"
                  icon={<Shield className="h-3.5 w-3.5 text-[#8c6239]" />}
                  buttonClassName="bg-[#fdf0d6] text-[#5c3d22] hover:bg-[#f3eada] pr-3"
                  menuClassName="right-0 left-auto min-w-[205px]"
                  className="min-w-[162px] sm:min-w-[180px]"
                />
              </div>

              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                aria-label="How Text World Agent Works"
                title="How Text World Agent Works"
                className="tactile-btn hidden items-center gap-1 rounded-full border border-[#d9c9ac] bg-[#fdf0d6] px-2.5 py-1.5 text-xs font-extrabold text-[#5c3d22] hover:bg-[#f3eada] sm:inline-flex"
              >
                <HelpCircle className="h-3.5 w-3.5 text-[#8c6239]" />
                <span>Guide</span>
              </button>
            </div>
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
              <button onClick={() => setErrorMsg(null)} className="rounded-md bg-[#fffcf5]/70 px-2 py-0.5 text-[11px]">
                Dismiss
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* MAIN VIEW SWITCHER */}
        <AnimatePresence mode="wait">
          {tab === "shelf" && (
            <motion.main
              key="shelf"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <GameShelf activeGameId={activeGameId} onSelectGame={handleLaunchGame} />
            </motion.main>
          )}

          {tab === "live" && activeGameId === "classic_dungeon" && classicSnap && (
            <motion.main
              key="live-classic"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_350px]"
            >
              <div className="flex min-w-0 flex-col gap-4">
                <MissionStrip
                  goal="Explore the 4-room dungeon, grab the key in Storage Room, unlock the Treasure Room door, and claim the treasure."
                  aiRole="Chooses moves from the compact World Slice JSON and self-corrects its map when surprised."
                  humanRole="Watch live, whisper co-op hints, or toggle Tag-Team to take over any turn."
                  status={
                    classicSnap.won
                      ? "Treasure claimed! Press Reset to run again."
                      : classicSnap.failed
                      ? "Turn limit reached. Press Reset to try another run."
                      : `Turn ${classicSnap.step}/${classicSnap.max_steps} — currently in ${classicSnap.world_model.current_room.replace(/_/g, " ")}.`
                  }
                />
                <DungeonMap
                  worldModel={classicSnap.world_model}
                  thought={classicSnap.last_reason}
                  actor={activeActor}
                  won={classicSnap.won}
                  lastAction={classicSnap.last_action}
                />
                <div className="tabletop-card flex flex-col gap-3 rounded-2xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => {
                          setTakeover(false);
                          setPlaying((p) => !p);
                        }}
                        disabled={classicSnap.won || classicSnap.failed}
                        className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-[#3b7a57] px-4 py-2 text-xs font-extrabold text-[#fbf6ec] shadow-[0_2px_0_#244c36] hover:bg-[#316849] disabled:opacity-50"
                      >
                        {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        {playing ? "Pause" : "Play"}
                      </button>
                      <button
                        onClick={doStepAI}
                        disabled={busy || classicSnap.won || classicSnap.failed}
                        className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-[#d9c9ac] bg-[#f2e8d5] px-3 py-2 text-xs font-extrabold text-[#2c221a] disabled:opacity-50"
                      >
                        <StepForward className="h-4 w-4" /> Step
                      </button>
                      <button
                        onClick={() => startNewGame("classic_dungeon")}
                        className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-[#d9c9ac] bg-[#fffcf5] px-3 py-2 text-xs font-extrabold text-[#5c3d22]"
                      >
                        <RotateCcw className="h-4 w-4" /> Reset
                      </button>
                      <div className="flex items-center rounded-lg border border-[#d9c9ac] bg-[#fbf6ec] p-0.5 sm:ml-1">
                        {([1, 2, 4] as const).map((s) => (
                          <button
                            key={s}
                            onClick={() => setSpeed(s)}
                            className={`rounded-md px-2 py-1 text-[11px] font-extrabold ${
                              speed === s ? "bg-[#8c6239] text-[#fbf6ec]" : "text-[#6c5b4c]"
                            }`}
                          >
                            {s}x
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setPlaying(false);
                        setTakeover((t) => !t);
                      }}
                      className={`tactile-btn inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-extrabold ${
                        takeover ? "border-[#3b7a57] bg-[#e3f0e7] text-[#235238]" : "border-[#d9c9ac] bg-[#fbf6ec] text-[#5c3d22]"
                      }`}
                    >
                      {takeover ? <Hand className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
                      Tag-Team: {takeover ? "ON" : "OFF"}
                    </button>
                  </div>
                  <div className="flex flex-col gap-3 border-t border-[#e8dac0] pt-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {classicSnap.world_slice.allowed_actions.map((act) => (
                        <button
                          key={act}
                          disabled={busy || classicSnap.won || classicSnap.failed}
                          onClick={() => {
                            setTakeover(true);
                            setPlaying(false);
                            doHumanMove({ action: act });
                          }}
                          className="tactile-btn rounded-lg border border-[#d9c9ac] bg-[#fffcf5] px-2.5 py-1 font-mono-code text-[11px] font-semibold text-[#3c2f23] hover:border-[#8c6239] hover:bg-[#fdf0d6] disabled:opacity-40"
                        >
                          {act}
                        </button>
                      ))}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!hint.trim()) return;
                        setPendingHint(hint.trim());
                        setHint("");
                      }}
                      className="flex w-full min-w-0 items-center gap-1.5 sm:flex-1 sm:max-w-sm"
                    >
                      <input
                        value={hint}
                        onChange={(e) => setHint(e.target.value)}
                        placeholder="Whisper a hint (Co-op)..."
                        className="w-full rounded-xl border border-[#d9c9ac] bg-[#fffcf5] px-3 py-1.5 text-xs focus:border-[#8c6239] focus:outline-none"
                      />
                      <button type="submit" className="rounded-xl bg-[#d98a2b] p-2 text-[#fbf6ec]">
                        <Send className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  </div>
                  {pendingHint && (
                    <div className="flex items-center gap-2 rounded-lg bg-[#fdf0d6] px-3 py-1.5 text-xs font-bold text-[#6e4826]">
                      <Sparkles className="h-3.5 w-3.5 text-[#d98a2b]" /> Hint queued: "{pendingHint}"
                    </div>
                  )}
                </div>
              </div>
              <aside className="min-w-0">
                <InspectorPanel
                  worldModel={classicSnap.world_model}
                  worldSlice={classicSnap.world_slice}
                  step={classicSnap.step}
                  maxSteps={classicSnap.max_steps}
                />
              </aside>
            </motion.main>
          )}

          {tab === "live" && activeGameId === "twin_explorers" && twinSnap && (
            <motion.main
              key="live-twin"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_350px]"
            >
              <div className="flex min-w-0 flex-col gap-4">
                <MissionStrip
                  goal="Work together to unlock the Grand Vault by holding the West pressure plate while the AI Locksmith fetches the key."
                  aiRole="AI Locksmith explores the East rooms, collects the key, and unlocks the Vault Gate."
                  humanRole="Human Scout moves to Plate West and presses the pressure plate to hold the gate open."
                  status={
                    twinSnap.won
                      ? "Grand Vault breached! Press Reset for a new run."
                      : twinSnap.failed
                      ? "Turn limit reached. Press Reset to try again."
                      : `Plate is ${twinSnap.plate_west_pressed ? "HELD OPEN" : "released"} · Key is ${twinSnap.has_key ? "collected" : "in Key Alcove"}.`
                  }
                />
                <TwinDungeonBoard state={twinSnap} />

                {/* Co-Op Controls */}
                <div className="tabletop-card flex flex-col gap-3 rounded-2xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e3f0e7] px-3 py-1 text-xs font-extrabold text-[#235238]">
                        <User className="h-3.5 w-3.5" /> Your Scout Actions
                      </span>
                      {twinSnap.scout_actions.map((act) => (
                        <button
                          key={act}
                          disabled={busy || twinSnap.won || twinSnap.failed}
                          onClick={() => doHumanMove({ action: act })}
                          className={`tactile-btn rounded-lg border px-2.5 py-1.5 font-mono-code text-[11px] font-bold transition disabled:opacity-40 ${
                            act === "toggle plate"
                              ? "border-[#3b7a57] bg-[#3b7a57] text-[#fbf6ec]"
                              : "border-[#d9c9ac] bg-[#fffcf5] text-[#2c221a] hover:bg-[#fdf0d6]"
                          }`}
                        >
                          {act.replace("scout_go ", "move ")}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={doStepAI}
                        disabled={busy || twinSnap.won || twinSnap.failed}
                        className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-[#d98a2b] px-4 py-2 text-xs font-extrabold text-[#2c221a] shadow-[0_2px_0_#9b5b10] hover:bg-[#c97c1e] disabled:opacity-50"
                      >
                        <Bot className="h-4 w-4" /> Step AI Locksmith
                      </button>
                      <button
                        onClick={() => setPlaying((p) => !p)}
                        disabled={twinSnap.won || twinSnap.failed}
                        className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-[#d9c9ac] bg-[#f2e8d5] px-3 py-2 text-xs font-extrabold text-[#2c221a] disabled:opacity-50"
                      >
                        {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        {playing ? "Pause AI" : "Auto AI"}
                      </button>
                      <button
                        onClick={() => startNewGame("twin_explorers")}
                        className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-[#d9c9ac] bg-[#fffcf5] px-3 py-2 text-xs font-extrabold text-[#5c3d22]"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {twinSnap.last_response && (
                    <p className="rounded-xl bg-[#f2e8d5]/70 px-3 py-2 text-xs font-semibold text-[#5c3d22]">
                      <span className="font-extrabold text-[#8c6239]">Log: </span>
                      {twinSnap.last_response}
                    </p>
                  )}
                </div>
              </div>

              {/* Twin Explorers Inspector */}
              <aside className="flex flex-col gap-4">
                <section className="tabletop-card rounded-2xl p-4">
                  <div className="mb-2.5 flex items-center justify-between">
                    <h3 className="font-display text-lg font-bold text-[#2c221a]">Co-Op Roles</h3>
                    <span className="rounded-full bg-[#f2e8d5] px-2.5 py-0.5 font-mono-code text-xs font-semibold text-[#5c3d22]">
                      Turn {twinSnap.step} / {twinSnap.max_steps}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs font-bold">
                    <div className="rounded-xl border border-[#3b7a57]/40 bg-[#e3f0e7] p-2.5 text-[#235238]">
                      <div>Scout (You)</div>
                      <div className="mt-0.5 font-mono-code text-[10px]">{twinSnap.scout_room}</div>
                    </div>
                    <div className="rounded-xl border border-[#d98a2b]/50 bg-[#fdf0d6] p-2.5 text-[#6e4826]">
                      <div>Locksmith (AI)</div>
                      <div className="mt-0.5 font-mono-code text-[10px]">{twinSnap.locksmith_room}</div>
                    </div>
                  </div>
                </section>

                <section className="tabletop-card rounded-2xl p-4">
                  <div className="mb-1.5 flex items-center justify-between">
                    <h3 className="font-display text-lg font-bold text-[#2c221a]">World Slice Inspector</h3>
                    <span className="rounded-full bg-[#e3f0e7] px-2 py-0.5 text-[10px] font-extrabold text-[#3b7a57]">
                      Compact
                    </span>
                  </div>
                  <p className="mb-2.5 text-[11px] leading-snug text-[#6c5b4c]">
                    The compact memory sheet the AI reads this turn — no long chat history.
                  </p>
                  <pre className="font-mono-code max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-[#d9c9ac] bg-[#f4ebd9] p-3 text-[11px] leading-relaxed text-[#33271d]">
                    {JSON.stringify(twinSnap.world_slice, null, 2)}
                  </pre>
                </section>

                <section className="tabletop-card rounded-2xl p-4">
                  <div className="mb-1.5 flex items-center justify-between">
                    <h3 className="font-display text-lg font-bold text-[#2c221a]">Belief Corrections</h3>
                    <span className="font-mono-code text-xs font-bold text-[#8c6239]">
                      {twinSnap.corrections.length}
                    </span>
                  </div>
                  <p className="mb-2.5 text-[11px] leading-snug text-[#6c5b4c]">
                    Times reality contradicted the AI&apos;s guess and forced it to update its map.
                  </p>
                  {twinSnap.corrections.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-[#d9c9ac] bg-[#fbf6ec] px-3 py-2 text-xs text-[#7d6a56]">
                      Move Scout west & press the plate to trigger a live gate belief update!
                    </p>
                  ) : (
                    <ul ref={twinCorrRef} className="flex flex-col gap-2">
                      {twinSnap.corrections.map((c, i) => (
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
              </aside>
            </motion.main>
          )}

          {tab === "live" && activeGameId === "parchment_spymaster" && spySnap && (
            <motion.main
              key="live-spymaster"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_350px]"
            >
              <div className="flex min-w-0 flex-col gap-4">
                <MissionStrip
                  goal="Find all team parchment cards on the 4×4 word grid before hitting the curse card or running out of mistakes."
                  aiRole={
                    spySnap.role === "human_spymaster"
                      ? "AI Operative reads your 1-word clue and guesses which parchment cards match."
                      : "AI Spymaster sees the secret card colors and gives you a clever 1-word clue."
                  }
                  humanRole={
                    spySnap.role === "human_spymaster"
                      ? "Human Spymaster gives a 1-word clue connecting team cards without hinting at the curse."
                      : "Human Operative flips parchment cards based on the AI's clue."
                  }
                  status={
                    spySnap.won
                      ? "All team cards sealed! Victory!"
                      : spySnap.failed
                      ? "Quest ended. Press Reset for a new 4×4 board."
                      : spySnap.current_clue
                      ? `Active clue: ${spySnap.current_clue.word} (${spySnap.guesses_left} guess${spySnap.guesses_left === 1 ? "" : "es"} left).`
                      : spySnap.role === "human_spymaster"
                      ? "Waiting for your 1-word clue below."
                      : "Click 'AI Give Clue' to start the round."
                  }
                />
                <SpymasterBoard
                  state={spySnap}
                  busy={busy}
                  onGiveClue={(clue, count) => doHumanMove({ clue, count })}
                  onFlipCard={(word) => doHumanMove({ word })}
                  onStepAI={doStepAI}
                  onSwapRole={(nextRole) => startNewGame("parchment_spymaster", provider, model, persona, { role: nextRole })}
                  onReset={() => startNewGame("parchment_spymaster", provider, model, persona, { role: spySnap.role })}
                />
              </div>
              <aside className="flex flex-col gap-4">
                <section className="tabletop-card rounded-2xl p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="font-display text-lg font-bold text-[#2c221a]">Clue & Score</h3>
                    <span className="rounded-full bg-[#f2e8d5] px-2.5 py-0.5 font-mono-code text-xs font-semibold text-[#5c3d22]">
                      {spySnap.team_found} / {spySnap.team_total}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-[#6c5b4c]">
                    Mistakes left: <span className="font-mono-code text-[#c84b31]">{spySnap.mistakes_left}</span>
                  </p>
                </section>
                <section className="tabletop-card rounded-2xl p-4">
                  <h3 className="mb-1 font-display text-lg font-bold text-[#2c221a]">World Slice Inspector</h3>
                  <p className="mb-2.5 text-[11px] leading-snug text-[#6c5b4c]">
                    The compact memory sheet the AI reads this turn — no long chat history.
                  </p>
                  <pre className="font-mono-code max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-[#d9c9ac] bg-[#f4ebd9] p-3 text-[11px] leading-relaxed text-[#33271d]">
                    {JSON.stringify(spySnap.world_slice, null, 2)}
                  </pre>
                </section>
                <section className="tabletop-card rounded-2xl p-4">
                  <h3 className="mb-1 font-display text-lg font-bold text-[#2c221a]">Belief Corrections</h3>
                  <p className="mb-2.5 text-[11px] leading-snug text-[#6c5b4c]">
                    Times reality contradicted the AI&apos;s guess and forced it to update its map.
                  </p>
                  {spySnap.corrections.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-[#d9c9ac] bg-[#fbf6ec] px-3 py-2 text-xs text-[#7d6a56]">
                      No misread clues yet!
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {spySnap.corrections.map((c, i) => (
                        <li key={`${i}-${c}`} className="rounded-xl border border-[#d98a2b]/50 bg-[#fdf0d6] px-3 py-2 text-xs font-semibold text-[#5c3d22]">
                          {c}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </aside>
            </motion.main>
          )}

          {tab === "live" && activeGameId === "mimic_relic_grid" && mimicSnap && (
            <motion.main
              key="live-mimic"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_350px]"
            >
              <div className="flex min-w-0 flex-col gap-4">
                <MissionStrip
                  goal="Uncover every Golden Relic on the 5×5 wooden grid using proximity numbers while avoiding sneaky Mimics."
                  aiRole={
                    mimicSnap.match_mode === "vs_ai"
                      ? "Competes with you to flip safe tiles using its live belief grid (safe/suspect/mimic badges)."
                      : "Teams up with you using proximity clues to uncover relics safely."
                  }
                  humanRole="Tap tiles to reveal relics or clue numbers; watch the AI update its beliefs after every flip."
                  status={
                    mimicSnap.won
                      ? "All Golden Relics uncovered! Victory!"
                      : mimicSnap.failed
                      ? "Out of hearts! Press Reset for a new 5×5 grid."
                      : `${mimicSnap.hearts_left} heart${mimicSnap.hearts_left === 1 ? "" : "s"} left · ${mimicSnap.human_relics + mimicSnap.ai_relics}/${mimicSnap.total_relics} relics found.`
                  }
                />
                <MimicGridBoard
                  state={mimicSnap}
                  busy={busy}
                  onFlipTile={(tile) => doHumanMove({ tile })}
                  onStepAI={doStepAI}
                  onSwitchMode={(mode) => startNewGame("mimic_relic_grid", provider, model, persona, { match_mode: mode })}
                  onReset={() => startNewGame("mimic_relic_grid", provider, model, persona, { match_mode: mimicSnap.match_mode })}
                />
              </div>
              <aside className="flex flex-col gap-4">
                <section className="tabletop-card rounded-2xl p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="font-display text-lg font-bold text-[#2c221a]">Match Score</h3>
                    <span className="rounded-full bg-[#fdf0d6] px-2.5 py-0.5 font-mono-code text-xs font-semibold text-[#6e4826]">
                      {mimicSnap.match_mode === "vs_ai" ? "Vs. AI" : "Co-Op"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs font-bold">
                    <div className="rounded-xl border border-[#3b7a57]/40 bg-[#e3f0e7] p-2.5 text-[#235238]">
                      You: {mimicSnap.human_relics} Relics
                    </div>
                    <div className="rounded-xl border border-[#d98a2b]/50 bg-[#fdf0d6] p-2.5 text-[#6e4826]">
                      AI: {mimicSnap.ai_relics} Relics
                    </div>
                  </div>
                </section>
                <section className="tabletop-card rounded-2xl p-4">
                  <h3 className="mb-1 font-display text-lg font-bold text-[#2c221a]">World Slice Inspector</h3>
                  <p className="mb-2.5 text-[11px] leading-snug text-[#6c5b4c]">
                    The compact memory sheet the AI reads this turn — no long chat history.
                  </p>
                  <pre className="font-mono-code max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-[#d9c9ac] bg-[#f4ebd9] p-3 text-[11px] leading-relaxed text-[#33271d]">
                    {JSON.stringify(mimicSnap.world_slice, null, 2)}
                  </pre>
                </section>
                <section className="tabletop-card rounded-2xl p-4">
                  <h3 className="mb-1 font-display text-lg font-bold text-[#2c221a]">Belief Corrections</h3>
                  <p className="mb-2.5 text-[11px] leading-snug text-[#6c5b4c]">
                    Times reality contradicted the AI&apos;s guess and forced it to update its map.
                  </p>
                  {mimicSnap.corrections.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-[#d9c9ac] bg-[#fbf6ec] px-3 py-2 text-xs text-[#7d6a56]">
                      Flip a tile to see live proximity belief updates!
                    </p>
                  ) : (
                    <ul className="flex max-h-48 flex-col gap-2 overflow-y-auto">
                      {[...mimicSnap.corrections].reverse().map((c, i) => (
                        <li key={`${i}-${c}`} className="rounded-xl border border-[#d98a2b]/50 bg-[#fdf0d6] px-3 py-2 text-xs font-semibold text-[#5c3d22]">
                          {c}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </aside>
            </motion.main>
          )}

          {tab === "replay" && replayWorldModel && replaySteps.length > 0 && (
            <motion.main
              key="replay"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_350px]"
            >
              <div className="flex min-w-0 flex-col gap-4">
                <MissionStrip
                  goal="Step through a recorded Classic Dungeon transcript to see how the AI used its World Slice JSON each turn."
                  aiRole="Recorded explorer whose beliefs and moves are replayed step by step."
                  humanRole="Use Prev, Next, or Auto Replay to inspect the World Slice and Belief Corrections."
                  status={
                    replayWorldModel.won
                      ? `Step ${replayIdx + 1}/${replaySteps.length} — Treasure claimed!`
                      : `Step ${replayIdx + 1}/${replaySteps.length} — currently in ${replayWorldModel.current_room.replace(/_/g, " ")}.`
                  }
                />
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
                    <span>Classic Replay (sample_logs/transcript.jsonl)</span>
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
              transition={{ duration: 0.2 }}
              className="tabletop-card rounded-2xl p-6"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#2c221a]">
                    Explorer Scoreboard
                  </h2>
                  <p className="text-sm text-[#6c5b4c]">
                    Keyed by (game, model, provider, mode) so Classic, Co-Op, and Assisted runs stay cleanly separated.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {(
                    [
                      { id: "all", label: "All Games" },
                      { id: "classic_dungeon", label: "Classic Dungeon" },
                      { id: "twin_explorers", label: "Twin Explorers" },
                      { id: "parchment_spymaster", label: "Spymaster" },
                      { id: "mimic_relic_grid", label: "Mimic Grid" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      onClick={() => {
                        setScoreFilter(f.id);
                        fetchScoreboard(f.id);
                      }}
                      className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                        scoreFilter === f.id
                          ? "bg-[#3b7a57] text-[#fbf6ec]"
                          : "border border-[#d9c9ac] bg-[#f2e8d5] text-[#5c3d22]"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#d9c9ac] text-xs font-extrabold uppercase tracking-wider text-[#6c5b4c]">
                      <th className="py-2.5 pr-4">Game</th>
                      <th className="py-2.5 pr-4">Model</th>
                      <th className="py-2.5 pr-4">Provider</th>
                      <th className="py-2.5 pr-4">Mode</th>
                      <th className="py-2.5 pr-4">Steps</th>
                      <th className="py-2.5 pr-4">Fallbacks</th>
                      <th className="py-2.5">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scoreboard.map((r) => (
                      <tr key={`${r.game_id}-${r.model}-${r.provider}-${r.mode}`} className="border-b border-[#e8dac0]/70 text-xs font-bold text-[#2c221a]">
                        <td className="py-3 pr-4">{r.game_title || r.game_id}</td>
                        <td className="py-3 pr-4 font-mono-code">{r.model}</td>
                        <td className="py-3 pr-4">{r.provider}</td>
                        <td className="py-3 pr-4">
                          <span className="rounded-full bg-[#fdf0d6] px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#6e4826]">
                            {r.mode || (r.assisted ? "assisted" : "pure")}
                          </span>
                        </td>
                        <td className="py-3 pr-4 font-mono-code">{r.steps}</td>
                        <td className="py-3 pr-4 font-mono-code">{r.fallbacks}</td>
                        <td className="py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                              r.won ? "bg-[#3b7a57] text-[#fbf6ec]" : "bg-[#f9e3dd] text-[#c84b31]"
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
        onConnectBrowserDirect={handleConnectBrowserDirect}
      />
      <GuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
