export interface ProviderInfo {
  id: string;
  label: string;
  kind: "ollama" | "openai";
  base_url: string;
  probe_url: string;
  port: number | null;
  online: boolean;
  models: string[];
  latency_ms: number | null;
  error?: string;
}

export interface CloudPreset {
  label: string;
  base_url: string;
  default_model: string;
}

export interface ModelsResponse {
  app_mode?: "local" | "hosted";
  demo_available?: boolean;
  demo_provider?: string | null;
  demo_model?: string | null;
  default_ollama_model: string;
  providers: ProviderInfo[];
  recommended_provider: string;
  recommended_model: string;
  cloud_preset_keys: Record<string, CloudPreset>;
  any_local_online: boolean;
  personas: string[];
}

export interface GameMeta {
  id: string;
  title: string;
  mode: string;
  badge: string;
  description: string;
}

export interface RoomExit {
  to: string | null;
  locked: boolean | null;
}

export interface WorldRoom {
  exits: Record<string, RoomExit>;
  objects: string[];
  visited: boolean;
}

export interface WorldModelData {
  objective: string;
  current_room: string;
  rooms: Record<string, WorldRoom>;
  doors: Record<string, { locked: boolean }>;
  inventory: string[];
  won: boolean;
  turns: number;
  corrections: string[];
}

export interface WorldSliceData {
  objective: string;
  current_room: string;
  objects_here: string[];
  exits_here: Record<string, { locked: boolean; leads_to_known_room: boolean; visited?: boolean }>;
  unexplored_exits: string[];
  inventory: string[];
  rooms_discovered_so_far: number;
  allowed_actions: string[];
  won: boolean;
}

export interface HistoryEntry {
  step: number;
  actor: "ai" | "human";
  action: string;
  reason?: string;
  game_response?: string;
  response?: string;
  corrections?: string[];
  fallback?: boolean;
  hint?: string | null;
  world_slice?: WorldSliceData;
  world_model?: WorldModelData;
}

export interface GameSnapshot {
  game_id?: string;
  session_id: string;
  provider: string;
  model: string;
  persona: string;
  step: number;
  max_steps: number;
  won: boolean;
  failed: boolean;
  assisted: boolean;
  fallbacks: number;
  duration_s: number;
  world_model: WorldModelData;
  world_slice: WorldSliceData;
  corrections?: string[];
  last_reason: string;
  last_action: string | null;
  last_response: string | null;
  history: HistoryEntry[];
}

export interface TwinState {
  game_id: "twin_explorers";
  session_id: string;
  provider: string;
  model: string;
  persona: string;
  step: number;
  max_steps: number;
  won: boolean;
  failed: boolean;
  assisted: boolean;
  fallbacks: number;
  duration_s: number;
  scout_room: string;
  locksmith_room: string;
  discovered: string[];
  plate_west_pressed: boolean;
  gate_open: boolean;
  has_key: boolean;
  vault_unlocked: boolean;
  turn: "human" | "ai";
  scout_actions: string[];
  world_slice: Record<string, unknown>;
  corrections: string[];
  last_reason: string;
  last_action: string | null;
  last_response: string | null;
  history: HistoryEntry[];
}

export interface ScoreRun {
  id: string;
  game_id?: string;
  game_title?: string;
  model: string;
  provider: string;
  mode?: string;
  steps: number;
  duration_s: number;
  fallbacks: number;
  assisted: boolean;
  won: boolean;
  timestamp: string;
}

export interface ReplayStep {
  step: number;
  world_slice_given_to_agent: WorldSliceData;
  model_reason: string;
  action_taken: string;
  game_response: string;
  corrections: string[];
}

export interface SpymasterCard {
  word: string;
  revealed: boolean;
  kind: "team" | "neutral" | "trap" | "hidden";
}

export interface SpymasterState {
  game_id: "parchment_spymaster";
  session_id: string;
  provider: string;
  model: string;
  persona: string;
  role: "human_spymaster" | "ai_spymaster";
  step: number;
  max_steps: number;
  won: boolean;
  failed: boolean;
  assisted: boolean;
  fallbacks: number;
  duration_s: number;
  cards: SpymasterCard[];
  current_clue: { word: string; count: number; by: string } | null;
  guesses_left: number;
  team_found: number;
  team_total: number;
  mistakes_left: number;
  world_slice: Record<string, unknown>;
  corrections: string[];
  last_reason: string;
  last_action: string | null;
  last_response: string | null;
  history: HistoryEntry[];
}

export interface MimicTile {
  id: string;
  r: number;
  c: number;
  revealed: boolean;
  revealed_by: "human" | "ai" | "starter" | null;
  kind: "empty" | "relic" | "mimic" | "hidden";
  clue: number | null;
  belief: "unknown" | "safe" | "suspect" | "mimic" | "empty" | "relic";
}

export interface MimicState {
  game_id: "mimic_relic_grid";
  session_id: string;
  provider: string;
  model: string;
  persona: string;
  match_mode: "vs_ai" | "coop";
  step: number;
  max_steps: number;
  won: boolean;
  failed: boolean;
  assisted: boolean;
  fallbacks: number;
  duration_s: number;
  tiles: MimicTile[];
  human_relics: number;
  ai_relics: number;
  total_relics: number;
  mimics_found: number;
  total_mimics: number;
  hearts_left: number;
  turn: "human" | "ai";
  world_slice: Record<string, unknown>;
  corrections: string[];
  last_reason: string;
  last_action: string | null;
  last_response: string | null;
  history: HistoryEntry[];
}
