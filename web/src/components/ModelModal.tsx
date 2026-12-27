import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  RefreshCw,
  Cpu,
  Cloud,
  Bot,
  CheckCircle2,
  AlertCircle,
  Key,
  Laptop,
  Sparkles,
  Copy,
  Check,
} from "lucide-react";
import type { ModelsResponse } from "../types";
import { ParchmentSelect } from "./ParchmentSelect";

export interface BrowserDirectConfig {
  baseUrl: string;
  model: string;
  kind: "ollama" | "openai";
}

interface ModelModalProps {
  open: boolean;
  onClose: () => void;
  modelsData: ModelsResponse | null;
  scanning: boolean;
  activeProvider: string;
  activeModel: string;
  onRescan: (customUrl?: string) => void;
  onSelect: (provider: string, model: string, customBaseUrl?: string) => void;
  onSaveCloud: (provider: string, baseUrl: string, model: string, apiKey: string) => void;
  onConnectBrowserDirect: (cfg: BrowserDirectConfig) => void;
}

export function ModelModal({
  open,
  onClose,
  modelsData,
  scanning,
  activeProvider,
  activeModel,
  onRescan,
  onSelect,
  onSaveCloud,
  onConnectBrowserDirect,
}: ModelModalProps) {
  const [customLocalUrl, setCustomLocalUrl] = useState("");
  const [cloudProvider, setCloudProvider] = useState("openai");
  const [cloudBaseUrl, setCloudBaseUrl] = useState("");
  const [cloudModel, setCloudModel] = useState("gpt-4o-mini");
  const [cloudKey, setCloudKey] = useState("");

  // Browser-Direct Local PC state
  const [bdUrl, setBdUrl] = useState("http://127.0.0.1:11434");
  const [bdKind, setBdKind] = useState<"ollama" | "openai">("ollama");
  const [bdModel, setBdModel] = useState("gemma4:e4b");
  const [bdStatus, setBdStatus] = useState<string | null>(null);
  const [bdError, setBdError] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const originForCmd =
    typeof window !== "undefined" && window.location.origin.startsWith("http")
      ? window.location.origin
      : "https://text-world-agent.onrender.com";
  const psVerifyCmd = `Stop-Process -Name "ollama","ollama app" -Force -ErrorAction SilentlyContinue; $env:OLLAMA_ORIGINS="${originForCmd}"; ollama serve`;

  const copyVerifyCmd = async () => {
    try {
      await navigator.clipboard.writeText(psVerifyCmd);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const presets = modelsData?.cloud_preset_keys ?? {};
  const isHosted = modelsData?.app_mode === "hosted";

  const handlePresetChange = (key: string) => {
    setCloudProvider(key);
    const p = presets[key];
    if (p) {
      setCloudBaseUrl(p.base_url);
      setCloudModel(p.default_model);
    }
  };

  const submitCloud = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloudKey.trim()) return;
    onSaveCloud(cloudProvider, cloudBaseUrl, cloudModel, cloudKey.trim());
    onClose();
  };

  const testAndConnectBrowserDirect = async () => {
    setBdError(null);
    setBdStatus("Probing your PC directly from the browser...");
    const clean = bdUrl.trim().replace(/\/+$/, "");
    const probe = bdKind === "ollama" ? `${clean}/api/tags` : `${clean}/v1/models`;
    try {
      const res = await fetch(probe);
      if (!res.ok) {
        if (res.status === 403 && bdKind === "ollama") {
          throw new Error(
            `HTTP 403 — Ollama blocked origin ${originForCmd}. Set OLLAMA_ORIGINS=${originForCmd} and restart Ollama.`
          );
        }
        throw new Error(`HTTP ${res.status} (${res.statusText || "Request rejected"}) at ${probe}`);
      }
      const data = await res.json();
      const firstModel =
        bdKind === "ollama"
          ? data.models?.[0]?.name
          : data.data?.[0]?.id;
      const chosenModel = firstModel || bdModel.trim();
      setBdModel(chosenModel);
      setBdStatus(`Connected! Found model: ${chosenModel}`);
      onConnectBrowserDirect({ baseUrl: clean, model: chosenModel, kind: bdKind });
      onClose();
    } catch (err: unknown) {
      const detail = err instanceof Error ? err.message : String(err);
      setBdStatus(null);
      setBdError(
        detail.startsWith("HTTP ")
          ? detail
          : `${detail} — Ensure your local server is running with CORS allowed for ${originForCmd} and click Allow on Chrome's Local Network Access prompt.`
      );
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2c221a]/45 p-4 backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="tabletop-card max-h-[90dvh] w-full max-w-2xl overflow-y-auto overflow-x-hidden rounded-2xl p-4 sm:p-6"
          >
            <div className="mb-5 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#2c221a]">
                  Choose Your Explorer Brain
                </h2>
                <p className="text-sm text-[#6c5b4c]">
                  {isHosted
                    ? "Hosted mode: use Mock Agent, Hosted Demo, your browser's session-only API key, or connect your own PC directly."
                    : "Local mode: auto-discovers local runtimes first, with session-only Cloud API & Mock Agent fallbacks."}
                </p>
              </div>
              <button
                onClick={onClose}
                className="rounded-xl border border-[#d9c9ac] bg-[#f2e8d5] p-2 text-[#2c221a] hover:bg-[#e8dac0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Mock Agent Quick Pick */}
            <div className="mb-4 flex flex-col gap-2">
              <button
                onClick={() => {
                  onSelect("mock", "Mock Agent");
                  onClose();
                }}
                className={`flex w-full items-center justify-between rounded-xl border-2 px-4 py-3 text-left transition ${
                  activeProvider === "mock"
                    ? "border-[#3b7a57] bg-[#e3f0e7]"
                    : "border-[#d9c9ac] bg-[#fbf6ec] hover:bg-[#f2e8d5]"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#3b7a57] text-[#fbf6ec]">
                    <Bot className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-[#2c221a]">
                      Mock Agent (Deterministic Offline Script)
                    </div>
                    <div className="text-xs text-[#6c5b4c]">
                      Instant play on every game — zero API key or GPU needed.
                    </div>
                  </div>
                </div>
                {activeProvider === "mock" && <CheckCircle2 className="h-5 w-5 text-[#3b7a57]" />}
              </button>

              {modelsData?.demo_available && (
                <button
                  onClick={() => {
                    onSelect("hosted_demo", modelsData.demo_model || "Demo Model");
                    onClose();
                  }}
                  className={`flex w-full items-center justify-between rounded-xl border-2 px-4 py-3 text-left transition ${
                    activeProvider === "hosted_demo"
                      ? "border-[#d98a2b] bg-[#fdf0d6]"
                      : "border-[#d9c9ac] bg-[#fbf6ec] hover:bg-[#fdf0d6]/60"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#d98a2b] text-[#2c221a]">
                      <Sparkles className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-sm font-extrabold text-[#2c221a]">
                        Hosted Demo ({modelsData.demo_model || "Shared Key"})
                      </div>
                      <div className="text-xs text-[#6c5b4c]">
                        Rate-limited free demo key provided by the host.
                      </div>
                    </div>
                  </div>
                  {activeProvider === "hosted_demo" && <CheckCircle2 className="h-5 w-5 text-[#d98a2b]" />}
                </button>
              )}
            </div>

            {/* Server-side Local Auto-Discovery (Local Mode only) */}
            {!isHosted && (
              <div className="mb-5">
                <div className="mb-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#6c5b4c]">
                    <Cpu className="h-4 w-4" />
                    Local LLM Runtimes (Server Auto-Discovery)
                  </div>
                  <button
                    onClick={() => onRescan(customLocalUrl.trim() || undefined)}
                    disabled={scanning}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#d9c9ac] bg-[#f2e8d5] px-2.5 py-1 text-xs font-bold text-[#2c221a] hover:bg-[#e8dac0] disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
                    Re-scan
                  </button>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  {modelsData?.providers.map((p) => (
                    <div
                      key={p.id}
                      className={`rounded-xl border p-3 ${
                        p.online
                          ? "border-[#3b7a57]/50 bg-[#e3f0e7]/60"
                          : "border-[#d9c9ac] bg-[#fbf6ec]/70"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-sm font-bold text-[#2c221a]">
                          <span className={`h-2 w-2 rounded-full ${p.online ? "bg-[#3b7a57]" : "bg-[#c84b31]/60"}`} />
                          {p.label}
                        </span>
                        <span className="font-mono-code text-[10px] text-[#6c5b4c]">
                          {p.online ? `${p.latency_ms}ms` : "offline"}
                        </span>
                      </div>
                      {p.online && p.models.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {p.models.slice(0, 6).map((m) => (
                            <button
                              key={m}
                              onClick={() => {
                                onSelect(p.id, m, p.base_url);
                                onClose();
                              }}
                              className={`rounded-lg border px-2 py-1 text-xs font-bold transition ${
                                activeProvider === p.id && activeModel === m
                                  ? "border-[#3b7a57] bg-[#3b7a57] text-[#fbf6ec]"
                                  : "border-[#b8ccb8] bg-[#fffcf5] text-[#2c221a] hover:bg-[#e3f0e7]"
                              }`}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1 text-[11px] text-[#6c5b4c]">
                          {p.online ? "Online, no models loaded." : `Not detected on port ${p.port ?? "custom"}.`}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                <div className="mt-2.5 flex gap-2">
                  <input
                    value={customLocalUrl}
                    onChange={(e) => setCustomLocalUrl(e.target.value)}
                    placeholder="Custom local OpenAI-compatible URL (e.g. http://127.0.0.1:11435)"
                    className="flex-1 rounded-lg border border-[#d9c9ac] bg-[#fffcf5] px-3 py-1.5 text-xs text-[#2c221a]"
                  />
                  <button
                    onClick={() => onRescan(customLocalUrl.trim() || undefined)}
                    className="rounded-lg border border-[#d9c9ac] bg-[#f2e8d5] px-3 py-1.5 text-xs font-bold text-[#2c221a]"
                  >
                    Probe
                  </button>
                </div>

                {!modelsData?.any_local_online && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#d98a2b]/50 bg-[#fdf0d6] px-3 py-2 text-xs text-[#5c3d22]">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#b86d14]" />
                    <span>No local LLM detected right now. Use <strong>Mock Agent</strong> or a session-only Cloud API key.</span>
                  </div>
                )}
              </div>
            )}

            {/* Connect My Local PC (Browser-Direct) */}
            <div className="mb-5 rounded-xl border border-[#8c6239]/35 bg-[#fbf6ec] p-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#5c3d22]">
                <Laptop className="h-4 w-4" />
                Connect My Local PC (Browser-Direct)
              </div>
              <p className="mb-2.5 text-[11px] leading-relaxed text-[#6c5b4c]">
                Your browser calls <span className="font-mono-code">127.0.0.1</span> directly and sends only the chosen action back to the server.
              </p>
              <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[152px_minmax(0,1fr)_140px]">
                <ParchmentSelect
                  value={bdKind}
                  onChange={(val) => {
                    const k = val as "ollama" | "openai";
                    setBdKind(k);
                    setBdUrl(k === "ollama" ? "http://127.0.0.1:11434" : "http://127.0.0.1:1234");
                  }}
                  options={[
                    { value: "ollama", label: "Ollama" },
                    { value: "openai", label: "OpenAI-Compat" },
                  ]}
                  ariaLabel="Local PC Provider Kind"
                  buttonClassName="min-h-[38px] py-2 pl-3 pr-3.5"
                />
                <input
                  value={bdUrl}
                  onChange={(e) => setBdUrl(e.target.value)}
                  className="min-h-[38px] min-w-0 rounded-lg border border-[#d9c9ac] bg-[#fffcf5] px-2.5 py-2 font-mono-code text-xs"
                />
                <input
                  value={bdModel}
                  onChange={(e) => setBdModel(e.target.value)}
                  placeholder="Model ID"
                  className="min-h-[38px] min-w-0 rounded-lg border border-[#d9c9ac] bg-[#fffcf5] px-2.5 py-2 font-mono-code text-xs"
                />
              </div>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={testAndConnectBrowserDirect}
                  className="min-h-[38px] rounded-lg bg-[#3b7a57] px-4 py-2 text-xs font-extrabold text-[#fbf6ec] hover:bg-[#316849]"
                >
                  Test & Connect
                </button>
                {bdStatus && <span className="text-[11px] font-bold text-[#3b7a57]">{bdStatus}</span>}
              </div>
              {bdError && (
                <div className="mt-2 rounded-lg border border-[#c84b31]/40 bg-[#f9e3dd] px-3 py-2 text-[11px] font-semibold text-[#7c2716] break-words">
                  {bdError}
                </div>
              )}
              <div className="mt-2.5 flex min-w-0 items-start justify-between gap-2 rounded-lg border border-[#d9c9ac] bg-[#f4ebd9] px-2.5 py-2">
                <code className="min-w-0 flex-1 whitespace-pre-wrap break-all font-mono-code text-[10px] leading-relaxed text-[#33271d]">
                  {psVerifyCmd}
                </code>
                <button
                  type="button"
                  onClick={copyVerifyCmd}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#d9c9ac] bg-[#fffcf5] px-2 py-0.5 text-[10px] font-bold text-[#5c3d22] hover:bg-[#fdf0d6]"
                  title="Copy Windows PowerShell command"
                >
                  {copiedCmd ? <Check className="h-3 w-3 text-[#3b7a57]" /> : <Copy className="h-3 w-3" />}
                  {copiedCmd ? "Copied" : "Copy"}
                </button>
              </div>
              <div className="mt-2.5 rounded-lg border border-[#d9c9ac]/80 bg-[#fffcf5]/80 px-2.5 py-2">
                <div className="mb-1 text-[10px] font-extrabold uppercase tracking-wide text-[#5c3d22]">
                  Common Ollama Fixes
                </div>
                <ul className="space-y-1 text-[10px] leading-relaxed text-[#6c5b4c]">
                  <li>• <strong>Getting HTTP 403?</strong> Fully quit the Ollama tray icon (both <span className="font-mono-code">ollama</span> and <span className="font-mono-code">ollama app</span>) before restarting so it reads <span className="font-mono-code">OLLAMA_ORIGINS</span>.</li>
                  <li>• <strong>Getting Failed to fetch?</strong> Keep the <span className="font-mono-code">ollama serve</span> terminal open while playing — or save <span className="font-mono-code">OLLAMA_ORIGINS</span> as a Windows User environment variable and relaunch Ollama from the Start menu.</li>
                  <li>• <strong>Taking a few seconds to start?</strong> Wait ~5–10s for GPU discovery (<span className="font-mono-code">Listening on 127.0.0.1:11434</span>); <span className="font-mono-code">ollama.com</span> timeout warnings in the log are harmless for local models.</li>
                  <li>• <strong>Chrome / LM Studio:</strong> Click <em>Allow</em> on Chrome's Local Network Access prompt, or launch LM Studio with <span className="font-mono-code">--cors</span>.</li>
                </ul>
              </div>
            </div>

            {/* Cloud API Fallback (Browser sessionStorage ONLY) */}
            <form onSubmit={submitCloud} className="rounded-xl border border-[#d9c9ac] bg-[#f2e8d5]/60 p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#6c5b4c]">
                  <Cloud className="h-4 w-4" />
                  Cloud API (Your Key • Per-Request)
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#fffcf5] px-2 py-0.5 text-[10px] font-bold text-[#6c5b4c]">
                  <Key className="h-3 w-3" /> sessionStorage only
                </span>
              </div>

              <div className="grid min-w-0 gap-2.5 sm:grid-cols-2">
                <ParchmentSelect
                  value={cloudProvider}
                  onChange={handlePresetChange}
                  options={Object.entries(presets).map(([k, v]) => ({
                    value: k,
                    label: v.label,
                  }))}
                  ariaLabel="Cloud API Provider"
                  buttonClassName="py-2 pl-3 pr-3.5"
                />
                <input
                  value={cloudModel}
                  onChange={(e) => setCloudModel(e.target.value)}
                  placeholder="Model ID (e.g. gpt-4o-mini)"
                  className="min-w-0 rounded-lg border border-[#d9c9ac] bg-[#fffcf5] px-3 py-2 text-xs text-[#2c221a]"
                />
                <input
                  type="password"
                  value={cloudKey}
                  onChange={(e) => setCloudKey(e.target.value)}
                  placeholder="Paste API key (sent per request, never saved server-side)"
                  className="min-w-0 rounded-lg border border-[#d9c9ac] bg-[#fffcf5] px-3 py-2 text-xs text-[#2c221a] sm:col-span-2"
                />
                {cloudProvider === "custom" && (
                  <input
                    value={cloudBaseUrl}
                    onChange={(e) => setCloudBaseUrl(e.target.value)}
                    placeholder="HTTPS Base URL (e.g. https://api.example.com/v1)"
                    className="min-w-0 rounded-lg border border-[#d9c9ac] bg-[#fffcf5] px-3 py-2 text-xs text-[#2c221a] sm:col-span-2"
                  />
                )}
              </div>

              <div className="mt-3 flex justify-end">
                <button
                  type="submit"
                  disabled={!cloudKey.trim()}
                  className="rounded-lg bg-[#8c6239] px-4 py-1.5 text-xs font-extrabold text-[#fbf6ec] hover:bg-[#704d2c] disabled:opacity-50"
                >
                  Use Cloud Key for This Tab
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
