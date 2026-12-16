# InterviewPilot AI — development plan

Target: functional macOS-first build within 24 hours. Functionality before polish.
Each phase ends with `npm run typecheck && npm test && npm run build` passing.
"Manual" items need a human with real hardware, OS permissions, a live meeting or real API keys.

Status legend: ✅ done and verified · 🟡 done, needs manual verification · ⬜ not started

---

## Phase 1 — Desktop application foundation

Deliverables
- electron-vite project: main / preload / renderer / shared, TypeScript strict.
- Secure BrowserWindow: context isolation, sandbox, no node integration, CSP, navigation and
  window.open blocked, permission handler allowing only audio media + display capture.
- Typed IPC layer with zod validation and sender checks.
- Encrypted API key storage via `safeStorage` (Deepgram, Anthropic); renderer can set/clear and
  see "configured: yes/no", never read the value.
- SQLite (`node:sqlite`) with versioned migrations: profile, experiences, projects,
  job_profiles, cv_documents, interview_sessions, transcript_segments, answers, consent_log, settings.
- React shell with sidebar navigation for all nine pages; pages not yet built say which phase
  delivers them.
- Tailwind CSS configured.

Acceptance criteria (status 2026-12-16)
- ✅ Built app opens with all nine pages navigable (driven over DevTools protocol).
- ✅ Renderer has no `require`/`process`; `window.api` exposes only `invoke`/`send`; unknown channels blocked (`secrets:get` → "Blocked channel").
- ✅ Invalid IPC payloads rejected (unit tests + live check).
- ✅ API key round-trip with real safeStorage in the running app; secrets.json holds only ciphertext.
- ✅ Migrations create all tables idempotently; foreign keys enforced (unit tests).
- ✅ typecheck, 42 unit tests, build pass.

## Phase 2 — System audio capture

Deliverables
- Native system audio via `getDisplayMedia` + `setDisplayMediaRequestHandler({ audio: 'loopback' })`
  (CoreAudio tap on macOS 14.2+), video tracks discarded.
- BlackHole fallback: device enumeration, auto-detect "BlackHole" inputs, selectable as system source.
- Separate microphone capture with selectable device.
- AudioWorklet: downmix + resample to 16 kHz mono Int16 PCM, ~100 ms frames.
- Frames streamed to main over validated IPC; main audio session tracks per-source frames,
  bytes, RMS/peak levels, and exposes stats to the UI. Sink interface ready for Deepgram.
- Audio Test panel (Live Interview page): start/stop, per-source live level meters, frame counters,
  permission status, setup guidance for BlackHole.
- Opt-in diagnostic: record a 5 s WAV of each source to a user-chosen file (off by default;
  nothing retained otherwise).

Acceptance criteria (status 2026-12-16)
- ✅ PCM conversion, resampling, RMS and WAV encoding unit-tested.
- ✅ Native system audio reaches main in real time: 222 frames / 22.2 s in 22 s, speech from `say` at -22 dBFS
  (peak 0.64) through the MacBook speakers. Launched as standalone Electron.app (its own TCC identity).
- 🟡 Headphones (wired/Bluetooth) and real Zoom/Teams/browser meeting audio: manual.
- 🟡 Microphone capture: code path done, not run (mic permission not yet granted to Electron). Manual.
- 🟡 Both sources concurrently: manual (needs mic permission).
- 🟡 BlackHole path: manual (BlackHole not installed on dev machine).
- 🟡 5 s diagnostic WAV export: manual (needs a folder picked in a dialog).
- ✅ No audio written to disk by default (only the explicit diagnostic writes files; session holds no buffers otherwise — unit-tested).

Findings
- Electron requires a video source for getDisplayMedia. We pass our own window (request.frame) as the throwaway
  video, so **Screen Recording permission is not needed**; only "System Audio Recording Only".
- If permission is missing, macOS returns an audio track that is already `ended` (no error). The app detects this
  and explains how to grant it.
- TCC attributes the request to the *responsible* process. Under `npm run dev` from a terminal, the terminal app
  needs the System Audio Recording permission; a packaged app asks for itself (Info.plist key set in `build.mac.extendInfo`).

## Phase 3 — Deepgram transcription

- Main-process WebSocket to Deepgram live API (`nova-3`, `linear16`, 16 kHz, interim results,
  `endpointing`, `utterance_end_ms`, smart formatting). One connection per source
  (system = Interviewer, mic = Me) or multichannel.
- Reconnect with backoff, keep-alive, graceful close; transcript segments persisted.
- Acceptance: unit tests on message parsing/segment assembly with recorded fixtures; manual live test with a real key.

## Phase 4 — Claude AI integration

- Anthropic Messages API from main with streaming; model configurable in Settings.
- Answer modes: short talking points, detailed, STAR, technical explanation.
- Grounding prompt: only facts from supplied knowledge; must flag gaps; never invent numbers.
- Acceptance: unit tests on prompt assembly; fabrication guard tests (answers referencing
  facts absent from context are flagged); manual test with a real key.

## Phase 5 — Personal knowledge base

- CV upload (PDF via `pdfjs`/`unpdf`, DOCX via `mammoth`), text extraction, editable parsed sections.
- CRUD for experience, projects, skills, job profiles; active job profile selection.
- Acceptance: extraction tests with sample PDF/DOCX; CRUD repository tests.

## Phase 6 — Interview intelligence

- Question detection on Interviewer turns (heuristics + Deepgram utterance end; optional LLM classification).
- Completed-turn detection, follow-up linkage to previous question.
- Auto-generate answer on detected question; history saved per session.
- Acceptance: unit tests on detector with transcript fixtures.

## Phase 7 — User interface

- Live Interview cockpit (transcript, detected question, answer cards, mode switcher),
  Mock Interview (Claude asks questions, user answers by mic, feedback), Dashboard, History.
- Consent gate before live sessions.

## Phase 8 — Testing and packaging

- End-to-end smoke test, electron-builder `.dmg` for x64 (and arm64/universal if requested),
  entitlements + Info.plist usage strings (microphone, audio capture), hardened runtime.
- Notarisation requires an Apple Developer ID (manual).

---

## Known risks

- macOS loopback audio behaviour depends on OS version and Chromium; CoreAudio tap requires
  macOS 14.2+ (dev machine is 15.8.3). If native capture fails on a user's machine, BlackHole is the fallback.
- In `npm run dev` the TCC permission prompt is attributed to Electron.app / the launching app,
  not "InterviewPilot AI"; packaged builds use the app's own identity.
- Electron's typings still say loopback is "Windows only"; behaviour on macOS is verified manually.
