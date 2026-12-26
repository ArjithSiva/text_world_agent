"""
Central configuration for the Text World Agent.
Change OLLAMA_MODEL here if you pull a different model with `ollama pull <name>`.
"""

# Must match `ollama list` exactly (name:tag)
OLLAMA_MODEL = "gemma4:e4b"

# Ollama's local REST endpoint (default when you run `ollama serve` / the app is running)
OLLAMA_URL = "http://localhost:11434/api/chat"

# Safety cap so a confused agent can't loop forever
MAX_STEPS = 25

# Request timeout (seconds) per model call
REQUEST_TIMEOUT = 300

# The objective handed to the agent every single step (it never sees history,
# only the current world slice + this objective — see query.py)
OBJECTIVE = "Find the key, unlock the treasure room, and take the treasure."

LOG_DIR = "logs"
WORLD_MODEL_SNAPSHOT = "logs/world_model_final.json"
TRANSCRIPT_PATH = "logs/transcript.jsonl"
