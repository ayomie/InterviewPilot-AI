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

## Phase 3 — Deepgram transcription ✅

- Main-process WebSocket per source (system = Interviewer, mic = You). Default model **Flux**
  (`flux-general-en`, v2 API, TurnInfo events, eager end-of-turn on the interviewer channel only);
  **Nova-3** selectable (v1 API, interim results, endpointing, utterance end).
- Reconnect with backoff, keep-alive pings, graceful CloseStream, auth failures stop retrying.
- Duplicate finals and mic echo of the interviewer (Dice similarity) are dropped; usage logged in seconds.
- Key validation (`GET /v1/projects`); key terms from verified skills boost recognition.
- Verified live (16 Dec 2026): spoken question transcribed correctly, speech end → final transcript 203–947 ms.

## Phase 4 — Claude answer engine ✅

- `src/main/ai`: streaming answers, fast model (`claude-haiku-5-5`) for concise/STAR/talking points,
  deep model (`claude-opus-5-5`, effort configurable, default low) for technical/detailed/scenario.
  Opus/Sonnet requests use Anthropic server-side fallbacks (refusal → fallback model).
- Speculative answer on eager end-of-turn, kept if the final transcript matches, regenerated otherwise;
  duplicate-question guard; new question cancels the previous automatic answer; manual cancel.
- System prompt (cached) enforces: never fabricate, "Gap:" when evidence is missing, theory vs practice,
  STAR for competency questions, follow-up continuity, documents/transcripts are untrusted data.
  Figures in an answer that are absent from the evidence are flagged in the UI.
- Structured outputs: CV extraction (optional), mock questions, post-interview evaluation (1–5 ratings).
- Verified live: concise answer first words 0.6–0.8 s; Opus technical answer first words 1.7 s at low effort.

## Phase 5 — Knowledge base ✅

- Documents: PDF (unpdf), DOCX (mammoth), TXT; extension + magic-byte checks, 15 MB limit, duplicate hash.
- Offline heading-based CV parser (verbatim text) or optional Claude extraction; everything lands as **pending**.
- Items: employment, education, qualification, skill, achievement, project, leadership, prepared answer,
  STAR example, evidence, employer research. Practical vs theoretical, interview profiles
  (Technology, Healthcare, Leadership, General).
- Only **verified** items are retrieved (FTS5 bm25 + profile/category boosts, top 8). Starter items for
  the user's roles carry names only and cannot be verified until details are added.
- Job profiles: JD, person spec, employer research, dates, status, evidence coverage (keywords covered vs gaps).

## Phase 6 — Screens and full pipeline ✅ (manual checks below)

Audio → Deepgram → turns → question detection → retrieval → job profile → Claude → streaming → history → evaluation.

| # | Screen | Status |
| --- | --- | --- |
| 01 | Dashboard | ✅ real counts, readiness checklist, recent sessions |
| 02 | Live Interview | ✅ verified with a spoken question end to end |
| 03 | Onboarding (6 steps) | ✅ |
| 04 | My CV | ✅ upload/drag-drop, versions, extracted text, review |
| 05 | My Experience | ✅ |
| 06 | My Projects | ✅ |
| 07 | Knowledge Base | ✅ search, groups, retrieval preview, storage |
| 08 | Job Profiles | ✅ details, evidence match, notes, generated question plan |
| 09 | Interview Setup | ✅ consent gate, audio test, answer preferences |
| 10 | Mock Interview | ✅ verified: questions, spoken answer, scored feedback |
| 11 | Interview History | ✅ analysis, Q&A, transcript, export, delete |
| 12 | Settings | ✅ general, API keys, AI & transcription, privacy & data |
| 13 | Splash | ✅ |
| 14 | Compact window | ✅ always-on-top, mirrors live session |
| 15 | Audio Configuration | ✅ devices, levels, permissions, BlackHole guide, diagnostic WAV |
| 16 | Session Summary | ✅ scores computed from real ratings only |

## Phase 7 — Testing and test report ✅

- `TEST_REPORT.md`: 103 automated tests, three live runs with measured latency, two echo bugs found and fixed.

## Phase 8 — Packaging and documentation 🟡

- ✅ Unsigned x64 DMG (`release/InterviewPilot AI-0.1.0.dmg`, 133 MB) with hardened runtime, entitlements,
  usage strings and app icon. The packaged app launches, is isolated, and reads the saved keys.
- ✅ Docs: README, docs/INSTALL.md (install, permissions, API setup, troubleshooting, unsigned vs signed),
  docs/USER_GUIDE.md, docs/TECHNICAL.md, docs/KNOWN_LIMITATIONS.md.
- 🟡 Permission prompts of the packaged app (manual). Signing and notarisation need an Apple Developer ID.

## Manual verification still needed

- Native system audio with wired and Bluetooth headphones in a real Zoom and Teams call.
- BlackHole fallback (not installed on the dev Mac).
- Diagnostic WAV recording export.
- Packaged app permission prompts under its own identity.

---

## Known risks

- macOS loopback audio behaviour depends on OS version and Chromium; CoreAudio tap requires
  macOS 14.2+ (dev machine is 15.8.3). If native capture fails on a user's machine, BlackHole is the fallback.
- In `npm run dev` the TCC permission prompt is attributed to Electron.app / the launching app,
  not "InterviewPilot AI"; packaged builds use the app's own identity.
- Electron's typings still say loopback is "Windows only"; behaviour on macOS is verified manually.
