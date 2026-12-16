# InterviewPilot AI — technical documentation

See `CLAUDE.md` for the architecture overview and rules, and `DEVELOPMENT_PLAN.md` for phase status.

## Processes

| Process | Responsibilities |
| --- | --- |
| Main (`src/main`) | Window hardening, permission handler, IPC registration with zod validation and sender checks, SQLite, safeStorage secrets, Deepgram WebSockets, Anthropic API, document import, audio session |
| Preload (`src/preload`) | `window.api` with `invoke`, `send` (audio frames only) and `onEvent`; allow-listed channels |
| Renderer (`src/renderer`) | React UI; captures audio with `getDisplayMedia` (loopback) and `getUserMedia` (mic), converts to 16 kHz mono Int16 PCM in an AudioWorklet and streams ~100 ms frames to main |
| Shared (`src/shared`) | IPC contracts, types, question analysis, audio maths, knowledge-base schemas (pure, unit-tested) |

Windows: the main window (1360×860) and an optional compact window (`#compact`, always on top). Both are trusted IPC
senders; audio capture always runs in the main window.

## Pipeline

1. Audio frames → `AudioSession` (levels, stats, optional 5 s diagnostic WAV) → `TranscriptionService`.
2. One Deepgram connection per source. Flux v2 (`flux-general-en`) emits `TurnInfo` events with `EagerEndOfTurn`,
   `TurnResumed` and `EndOfTurn`; Nova-3 (v1) uses interim results and utterance end.
3. Finals are de-duplicated; mic finals are held 1.5 s and dropped when they match or are a fragment of the
   interviewer's turn (speaker bleed), or of a mock question the app read aloud.
4. Interviewer finals are analysed (`src/shared/questions.ts`): is it a question, category, parts, follow-up.
5. `AnswerEngine` (`src/main/ai/engine.ts`): eager turn → speculative answer; resumed → cancel; final → keep if the
   text matches (≥0.92 similarity) or regenerate. Duplicate questions within 10 minutes are skipped.
6. Retrieval (`KnowledgeRepo.retrieve`): verified items only, FTS5 bm25 over title, organisation, role, body and
   tags, with boosts for the active profile, the question category and practical experience; top 8.
7. Prompt (`src/main/ai/prompt.ts`): cached system prompt with the grounding rules; the user message wraps job
   profile, verified skills, evidence, recent conversation and the question in tags. Tag-like text inside documents or
   transcripts is neutralised so it cannot close a tag.
8. Streaming answer events to the renderer; the answer, evidence ids, tokens and latency are stored. Figures that are
   not in the evidence are flagged.
9. After the session, `evaluateSession` asks Claude for structured feedback (JSON schema) and stores it.

## Models

| Use | Default | Setting |
| --- | --- | --- |
| Concise, talking points, STAR, CV extraction, mock questions | `claude-haiku-5-5` | `ai.fastModel` |
| Technical, detailed, scenario, evaluation | `claude-opus-5-5`, effort low | `ai.deepModel`, `ai.deepEffort` |

Opus 5.5 and Sonnet 5.5 requests use Anthropic's server-side fallback beta (`server-side-fallback-2026-07-01`,
`fallbacks: "default"`) so a safety-classifier refusal is retried on a fallback model.

## Data

SQLite via `node:sqlite` in `~/Library/Application Support/InterviewPilot AI/interviewpilot.db`. Tables: settings,
profile, documents, kb_items + kb_fts (FTS5), job_profiles, interview_sessions, transcript_segments, answers,
usage_log, consent_log. Versioned migrations in `src/main/db/index.ts`. Raw audio is never stored.

## Security

- `contextIsolation`, `sandbox`, no Node integration, `webSecurity`, strict CSP, navigation and `window.open` blocked.
- Permission handler allows only audio `media` and `display-capture` from the app's own origin.
- Every IPC channel has a zod schema; payloads are parsed in main and senders other than the app's windows are rejected.
- API keys are encrypted with safeStorage; no channel returns a key.
- Imported files are checked by extension, size and magic bytes before parsing.

## Build

```bash
nvm use
npm install
npm run typecheck && npm test && npm run build
CSC_IDENTITY_AUTO_DISCOVERY=false npm run dist:all   # unsigned x64 DMG and Windows installer in release/
```

For a signed and notarised build set `CSC_LINK`, `CSC_KEY_PASSWORD` and the notarisation variables for
electron-builder (`APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`) and add `"notarize": true` under `build.mac`.
