# Text World Agent

**HackTronix 2.0 · Track B (Artificial Intelligence) · Final Round · Track 1 — Text World Agent**

An agent that explores a small text-adventure world, keeps a structured,
persistent **World Model** instead of a growing chat history, and uses a
local small language model (via [Ollama](https://ollama.com)) as a pure
function: `next_action = f(objective, current_world_slice)`.

```
[WORLD INPUT]  --game.py-->  raw text
      |
      v
[EXTRACTOR]  (extractor.py) --> structured observation
      |
      v
[WORLD MODEL] (world_model.py, updater.py) --> persistent structured store
      |
      v
[QUERY]      (query.py) --> small "world slice" (NOT the whole model)
      |
      v
[SLM AGENT]  (agent.py) --> { objective + world slice } --> one action
      |
      v
   back to game.py, repeat (main.py)
```

The agent is never shown conversation history. Every turn's prompt is built
fresh from whatever the world model currently believes — see `query.py`.

---

## 1. What's in the box

| File | Role (matches the problem statement's architecture) |
|---|---|
| `game.py` | The text-adventure environment (ground truth, hidden from the agent) |
| `extractor.py` | Parses the game's raw text into a structured observation |
| `world_model.py` | Persistent structured store: rooms, exits, doors, inventory. Merges observations and **detects/logs contradictions** (state reconciliation) |
| `updater.py` | Applies each turn's observation to the world model; backfills the room graph; directly corrects the "door locked" belief the instant an unlock is confirmed |
| `query.py` | Builds the compact "world slice" handed to the agent each turn (stays small no matter how much of the map has been explored) |
| `agent.py` | Calls the local Ollama model; a pure function of `(objective, world_slice) -> action` |
| `mock_agent.py` | A scripted, non-LLM stand-in agent — lets you test the whole pipeline without Ollama running |
| `main.py` | The agent loop that wires everything together |
| `config.py` | Model name, step limit, objective — change things here |
| `sample_logs/` | A pre-recorded successful run (via `--mock`) so you can see the expected output shape before running the real thing |

## 2. The world

```
Storage Room --east--- Hallway ---east(locked)--> Treasure Room
                          |
                        south
                          |
                       Entrance
```

**Objective:** find the key, unlock the treasure room, take the treasure.
The agent starts knowing nothing except that it's in the Entrance — it has
to explore, and the world model fills in as it goes, exactly matching the
"agent completes objectives in an environment it has not fully seen before"
requirement.

## 3. Setup

Tested against your specs (Ultra 9 185H / 16GB RAM / RTX 4070 8GB).

> **Competition rule note:** the Final Round problem statement explicitly
> **prohibits GPU and cloud API use** for this track — only local CPU
> inference is allowed. Ollama will use your RTX 4070 automatically if it
> can, which is fine for your own testing/speed, but if you need to submit
> a CPU-only compliant run, start the Ollama server with GPU disabled first
> (e.g. `set CUDA_VISIBLE_DEVICES=` on Windows / `CUDA_VISIBLE_DEVICES=`
> before `ollama serve` on WSL/Linux — the exact flag can change between
> Ollama versions, so check `ollama --help` / the Ollama docs if this
> doesn't work on your installed version).

### 3.1 Install Python deps

```bash
cd text_world_agent
pip install -r requirements.txt
```

### 3.2 Make sure Ollama is running with your model

You already have `gemma4:e4b` pulled (`ollama list` shows it). Just make
sure the Ollama app/service is running, then confirm:

```bash
ollama list
```

If `gemma4:e4b` isn't listed, pull it:

```bash
ollama pull gemma4:e4b
```

`config.py` already points at `gemma4:e4b` — change `OLLAMA_MODEL` there if
you switch models later.

## 4. Run it

**Step 1 — sanity-check the pipeline with no LLM at all** (fast, always
deterministic, solves the map in 7 steps):

```bash
python main.py --mock
```

**Step 2 — run it for real with your local model:**

```bash
python main.py
```

Optional flags:

```bash
python main.py --model gemma4:e4b --max-steps 15
```

Every run prints each step live and writes:

- `logs/world_model_final.json` — the final structured world model (rooms,
  exits, doors, inventory, and the `corrections` audit log)
- `logs/transcript.jsonl` — one JSON line per step: the exact world slice
  the agent was given, its raw model output, the action taken, and the
  game's response — everything a judge needs to reproduce and inspect a run

## 5. What "good" looks like here (and how this project shows it)

- **Multi-step objective in an unseen environment** — the agent only knows
  the Entrance exists at the start; `sample_logs/transcript.jsonl` shows it
  discovering the Hallway, Storage Room, and Treasure Room in sequence.
- **Structured, human-readable, consistent world model** —
  `sample_logs/world_model_final.json` is plain JSON, one entry per room.
- **Self-correction on contradicting information** — when the agent
  unlocks the door, `updater.py` immediately flips the stored belief from
  `locked: true` to `locked: false` and appends a line to `corrections`
  (see the final `"corrections"` list in the sample log) instead of leaving
  a stale/wrong belief in place.
- **World slice doesn't grow unboundedly** — `query.py` always returns
  roughly the same handful of fields (current room, its exits/objects,
  inventory, allowed actions), regardless of how many rooms have been
  explored — the map's *size* lives in `world_model.py`, not in what the
  LLM has to read each turn.

## 6. Extending it (optional, if you want to go further before judging)

- Swap `game.py` for Microsoft's [TextWorld](https://github.com/microsoft/TextWorld)
  or [Frotz](https://github.com/DavidGriffith/frotz) to test against a
  bigger, procedurally generated or classic game — you'd only need to
  rewrite `extractor.py`'s regexes to match that engine's text format;
  everything else (world model, updater, query, agent) stays the same.
- Add a second objective type (e.g. "find item X and bring it to room Y")
  to demonstrate the agent isn't just memorizing one fixed script.
- Track 2 (Vision World Modeler) in the same problem statement is a
  separate, independent problem — this repo only covers Track 1.

## 7. Troubleshooting

- **`requests.exceptions.ConnectionError`** — Ollama isn't running. Start
  the Ollama app, or run `ollama serve` in a terminal.
- **Agent keeps picking `look`/fallback actions** — usually means the model
  isn't returning valid JSON. `agent.py` already sets `"format": "json"`
  and falls back gracefully, but you can inspect exactly what the model
  said in `logs/transcript.jsonl` under `model_reason` for each step, or
  print `decision["raw_model_output"]`.
- **Model is slow** — `gemma4:e4b` is a ~9.6GB model; on CPU-only this can
  take a while per step on a laptop. Reduce `MAX_STEPS` in `config.py`
  while iterating, or test with `--mock` first.
