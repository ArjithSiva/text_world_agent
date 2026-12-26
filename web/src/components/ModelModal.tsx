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
} from "lucide-react";
import type { ModelsResponse } from "../types";

interface ModelModalProps {
  open: boolean;
  onClose: () => void;
  modelsData: ModelsResponse | null;
  scanning: boolean;
  activeProvider: string;
  activeModel: string;
  onRescan: (customUrl?: string) => void;
  onSelect: (provider: string, model: string, customBaseUrl?: string) => void;
  onSaveCloud: (provider: string, baseUrl: string, model: string, apiKey: string) => Promise<void>;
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
}: ModelModalProps) {
  const [customLocalUrl, setCustomLocalUrl] = useState("");
  const [cloudProvider, setCloudProvider] = useState("openai");
  const [cloudBaseUrl, setCloudBaseUrl] = useState("");
  const [cloudModel, setCloudModel] = useState("gpt-4o-mini");
  const [cloudKey, setCloudKey] = useState("");
  const [savingCloud, setSavingCloud] = useState(false);

  const presets = modelsData?.cloud_preset_keys ?? {};

  const handlePresetChange = (key: string) => {
    setCloudProvider(key);
    const p = presets[key];
    if (p) {
      setCloudBaseUrl(p.base_url);
      setCloudModel(p.default_model);
    }
  };

  const submitCloud = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloudKey.trim()) return;
    setSavingCloud(true);
    try {
      await onSaveCloud(cloudProvider, cloudBaseUrl, cloudModel, cloudKey);
      onClose();
    } finally {
      setSavingCloud(false);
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
            className="tabletop-card max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6"
          >
            <div className="mb-5 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#2c221a]">
                  Choose Your Explorer Brain
                </h2>
                <p className="text-sm text-[#6c5b4c]">
                  Auto-discovers local runtimes first, with session-only Cloud API & Mock Agent fallbacks.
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
            <div className="mb-5">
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
                      Mock Agent (Deterministic 7-Step Run)
                    </div>
                    <div className="text-xs text-[#6c5b4c]">
                      No LLM needed — instant pipeline testing & persona flavor.
                    </div>
                  </div>
                </div>
                {activeProvider === "mock" && (
                  <CheckCircle2 className="h-5 w-5 text-[#3b7a57]" />
                )}
              </button>
            </div>

            {/* Local LLM Auto-Discovery */}
            <div className="mb-5">
              <div className="mb-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#6c5b4c]">
                  <Cpu className="h-4 w-4" />
                  Local LLM Runtimes
                </div>
                <button
                  onClick={() => onRescan(customLocalUrl.trim() || undefined)}
                  disabled={scanning}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#d9c9ac] bg-[#f2e8d5] px-2.5 py-1 text-xs font-bold text-[#2c221a] hover:bg-[#e8dac0] disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
                  Re-scan Local LLMs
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
                        <span
                          className={`h-2 w-2 rounded-full ${
                            p.online ? "bg-[#3b7a57]" : "bg-[#c84b31]/60"
                          }`}
                        />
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

              {/* Custom Local URL */}
              <div className="mt-2.5 flex gap-2">
                <input
                  value={customLocalUrl}
                  onChange={(e) => setCustomLocalUrl(e.target.value)}
                  placeholder="Custom local OpenAI-compatible URL (e.g. http://127.0.0.1:11435)"
                  className="flex-1 rounded-lg border border-[#d9c9ac] bg-[#fffcf5] px-3 py-1.5 text-xs text-[#2c221a] placeholder:text-[#9c8c7b] focus:border-[#8c6239] focus:outline-none"
                />
                <button
                  onClick={() => onRescan(customLocalUrl.trim() || undefined)}
                  className="rounded-lg border border-[#d9c9ac] bg-[#f2e8d5] px-3 py-1.5 text-xs font-bold text-[#2c221a] hover:bg-[#e8dac0]"
                >
                  Probe
                </button>
              </div>

              {!modelsData?.any_local_online && (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#d98a2b]/50 bg-[#fdf0d6] px-3 py-2 text-xs text-[#5c3d22]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#b86d14]" />
                  <span>
                    No local LLM server was detected right now. You can use{" "}
                    <strong>Mock Agent</strong> immediately, or enter a{" "}
                    <strong>session-only Cloud API key</strong> below.
                  </span>
                </div>
              )}
            </div>

            {/* Cloud API Fallback (Session-Only) */}
            <form onSubmit={submitCloud} className="rounded-xl border border-[#d9c9ac] bg-[#f2e8d5]/60 p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#6c5b4c]">
                  <Cloud className="h-4 w-4" />
                  Cloud API Fallback (In-Memory Only)
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#fffcf5] px-2 py-0.5 text-[10px] font-bold text-[#6c5b4c]">
                  <Key className="h-3 w-3" /> Never saved to disk
                </span>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <select
                  value={cloudProvider}
                  onChange={(e) => handlePresetChange(e.target.value)}
                  className="rounded-lg border border-[#d9c9ac] bg-[#fffcf5] px-3 py-2 text-xs font-bold text-[#2c221a]"
                >
                  {Object.entries(presets).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
                <input
                  value={cloudModel}
                  onChange={(e) => setCloudModel(e.target.value)}
                  placeholder="Model ID (e.g. gpt-4o-mini)"
                  className="rounded-lg border border-[#d9c9ac] bg-[#fffcf5] px-3 py-2 text-xs text-[#2c221a]"
                />
                <input
                  type="password"
                  value={cloudKey}
                  onChange={(e) => setCloudKey(e.target.value)}
                  placeholder="Paste API key (kept in RAM only)"
                  className="rounded-lg border border-[#d9c9ac] bg-[#fffcf5] px-3 py-2 text-xs text-[#2c221a] sm:col-span-2"
                />
                {cloudProvider === "custom" && (
                  <input
                    value={cloudBaseUrl}
                    onChange={(e) => setCloudBaseUrl(e.target.value)}
                    placeholder="Custom Base URL (e.g. https://api.example.com/v1)"
                    className="rounded-lg border border-[#d9c9ac] bg-[#fffcf5] px-3 py-2 text-xs text-[#2c221a] sm:col-span-2"
                  />
                )}
              </div>

              <div className="mt-3 flex justify-end">
                <button
                  type="submit"
                  disabled={!cloudKey.trim() || savingCloud}
                  className="rounded-lg bg-[#8c6239] px-4 py-1.5 text-xs font-extrabold text-[#fbf6ec] hover:bg-[#704d2c] disabled:opacity-50"
                >
                  {savingCloud ? "Connecting..." : "Use Cloud API for This Session"}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
