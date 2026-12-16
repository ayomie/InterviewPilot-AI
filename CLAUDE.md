# InterviewPilot AI — project guide for Claude

macOS-first Electron desktop app for interview preparation and **authorised** live interview
assistance. It captures meeting audio (Teams, Zoom, browser), transcribes it with Deepgram,
detects questions, and drafts answers grounded strictly in the user's own CV, experience,
projects and the target job description, using the Anthropic Claude API.

See `DEVELOPMENT_PLAN.md` for milestones and status, `TEST_REPORT.md` for results, `docs/` for user and technical docs.

## Development environment (inspected 2026-12-16)

| Item | Value |
| --- | --- |
| macOS | 15.8.3 (24H241) |
| CPU | Intel Core i7-9750H, **x86_64** (not Apple Silicon) |
| System Node | v12.18.1 (too old — do not use) |
| Project Node | **v24.15** via nvm (`.nvmrc`). Always run `nvm use` first. |
| npm | 11.12 (with Node 24) |
| Electron | 45.7 (bundles Node 24.23, Chromium 156) |
| Xcode | Command Line Tools only (no full Xcode) |
| Audio devices | MacBook Pro Microphone, MacBook Pro Speakers; BlackHole not installed |

Shell note for agents: every Bash call must start with
`export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh" >/dev/null; nvm use 24 >/dev/null`
or `node`/`npm` resolve to the old system Node 12.

## Stack

Electron 45 · React 19 · TypeScript · Vite 8 via electron-vite 6 · Tailwind CSS 4 ·
SQLite via the built-in `node:sqlite` module (no native addon to rebuild) · zod for IPC validation ·
Deepgram Flux/Nova-3 over WebSocket (`ws`) · Anthropic SDK (`claude-haiku-5-5` fast, `claude-opus-5-5` deep, server-side fallbacks) ·
unpdf + mammoth for documents · electron-builder for packaging.

## Architecture

```
src/
  shared/      Pure TS shared by all processes: IPC contracts (zod schemas), types, audio math.
               No Electron or DOM imports. Unit-tested in Node.
  main/        Electron main process. Owns all secrets, network calls to Deepgram/Anthropic,
               SQLite, file access and audio session state.
    ipc.ts       Typed, validated IPC registration (every handler validates input with zod
                 and checks the sender frame is our own window).
    secrets.ts   API keys encrypted with Electron safeStorage (macOS Keychain-backed key),
                 stored as ciphertext in userData. Plaintext never leaves main.
    db/          node:sqlite connection, versioned migrations, repositories.
    audio/       Display-media handler (system loopback), audio session that receives PCM
                 frames from the renderer, computes levels, and fans out to sinks (Deepgram).
  preload/     contextBridge exposing a minimal, typed `window.api`. No raw ipcRenderer.
  renderer/    React UI. Captures audio with Web APIs (getDisplayMedia loopback +
               getUserMedia mic), converts to 16 kHz mono Int16 PCM in an AudioWorklet
               and streams frames to main. Never sees API keys.
```

### Audio pipeline

1. **System audio (native, default)**: renderer calls `getDisplayMedia`; main's
   `setDisplayMediaRequestHandler` answers with `audio: 'loopback'`. On macOS 14.2+ Chromium
   uses the CoreAudio process-tap API, which captures the system output mix *before* it reaches
   the output device, so it works with wired, USB and Bluetooth headphones. Video tracks are
   stopped immediately; only audio is used. Requires the "Screen & System Audio Recording"
   permission (`NSAudioCaptureUsageDescription`).
2. **System audio (fallback)**: BlackHole 2ch virtual device. User creates a Multi-Output
   Device (headphones + BlackHole) in Audio MIDI Setup and selects BlackHole as the
   "system audio source" in Settings; the app captures it with `getUserMedia({deviceId})`.
3. **Microphone**: separate `getUserMedia` stream with echo cancellation. Kept on its own
   channel so the transcript can label "Interviewer" (system) vs "Me" (mic) without diarization.
4. Both streams → AudioWorklet → 16 kHz mono Int16 PCM frames (~100 ms) → IPC → main.
5. Main forwards frames to the transcription sink (Deepgram, Phase 3). **Raw audio is never
   written to disk** unless the user explicitly runs the diagnostic test recording.

## Product rules (non-negotiable)

- **Never fabricate** experience, qualifications, employers, dates, achievements or statistics.
  Answers may only use facts present in the user's stored profile/CV/projects or the job
  description. If the knowledge base lacks something, the answer must say so or suggest how the
  user could answer honestly. Prompts must enforce this and tests must check it.
- Live assistance requires explicit acknowledgement of participant consent and employer/
  interviewer permission before a live session can start. Record the acknowledgement locally.
- Store profiles, history and transcripts locally only (SQLite in userData).
- Do not retain raw audio by default.

## Security rules

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`.
- Strict CSP on the renderer. No remote content loaded into the app window.
- Block `window.open`, navigation away from the app, and `webview`.
- Every IPC channel is declared in `src/shared/ipc.ts` with a zod schema; handlers reject
  invalid payloads and senders other than our main frame.
- API keys: only stored via `secrets.ts` (safeStorage). Renderer can set a key and ask
  whether one is set, but can never read it back.
- Deny all permission requests except `media` (audio only) and `display-capture` from our own origin.

## Development rules

- Prioritise working functionality over visual polish until audio + AI pipeline are verified.
- No placeholder features: if something is not implemented, the UI says so plainly.
- Avoid unnecessary dependencies; prefer platform APIs (`node:sqlite`, Web Audio, `fetch`/`WebSocket`).
- Keep pure logic in `src/shared` or small modules so it can be unit-tested without Electron.
- After each phase: `npm run typecheck && npm test && npm run build`. Fix failures before moving on.
- Never claim a test passed without running it. Anything needing real hardware, permissions,
  a live meeting or real API keys is listed under "Manual verification" in DEVELOPMENT_PLAN.md.
- Do not push, merge or open PRs without the user's go-ahead.

## macOS permissions during development

- System audio: "System Audio Recording Only" (Privacy & Security > Screen & System Audio Recording).
  Full Screen Recording is not required (we use our own window as the discarded video source).
- macOS asks on behalf of the *responsible* process: with `npm run dev` that is the terminal/IDE that launched it.
  To test with Electron's own identity: `npm run build && open -n -a "$PWD/node_modules/electron/dist/Electron.app" --args "$PWD"`.
- Missing permission shows up as an audio track that is already `ended`, with no error.
- Never click Allow on permission prompts on the user's behalf.

## Commands

```bash
nvm use           # Node 24
npm install
npm run dev       # launch app with hot reload
npm run typecheck
npm test          # vitest unit tests
npm run build     # production bundle into out/
CSC_IDENTITY_AUTO_DISCOVERY=false npm run dist:all  # unsigned x64 .dmg and Windows .exe installer in release/ (always build both)
```
