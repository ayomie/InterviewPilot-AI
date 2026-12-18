# InterviewPilot AI

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-47848F?logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-5FA04E?logo=nodedotjs&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white)
![Zod](https://img.shields.io/badge/Zod-3E67B1?logo=zod&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?logo=vitest&logoColor=white)
![Deepgram](https://img.shields.io/badge/Deepgram-13EF93?logoColor=black)
![Claude API](https://img.shields.io/badge/Claude_API-D97757?logo=anthropic&logoColor=white)
![macOS](https://img.shields.io/badge/macOS-000000?logo=apple&logoColor=white)
![Windows](https://img.shields.io/badge/Windows-0078D4?logoColor=white)

A macOS desktop app for interview preparation and **authorised** live interview assistance. It transcribes meeting
audio (Zoom, Teams, browser) with Deepgram, detects the interviewer's questions, and drafts answers with Claude that
are grounded only in the CV, experience, projects and job description you have reviewed and verified.
It never invents experience: when there is no evidence, it says so.

- Install, permissions, API keys and troubleshooting: [docs/INSTALL.md](docs/INSTALL.md)
- How to use it: [docs/USER_GUIDE.md](docs/USER_GUIDE.md)
- Architecture, pipeline, data and build: [docs/TECHNICAL.md](docs/TECHNICAL.md)
- Test results and measured latency: [TEST_REPORT.md](TEST_REPORT.md)
- Known limitations: [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md)
- Phase status: [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md)

## Built with

| Area | Technologies |
| --- | --- |
| Language | TypeScript (main process, preload and UI), CSS |
| Desktop app | Electron 45, packaged with electron-builder (macOS DMG, Windows NSIS installer) |
| User interface | React 19, Tailwind CSS 4, Vite 8 via electron-vite |
| Audio | Web Audio API with an AudioWorklet (16 kHz PCM), native system-audio loopback capture, optional BlackHole on macOS |
| Speech to text | Deepgram Flux and Nova-3 over WebSocket (`ws`) |
| AI answers and feedback | Anthropic Claude API (`@anthropic-ai/sdk`), with prompt caching and web search for employer research |
| Data | SQLite via Node's built-in `node:sqlite`, with FTS5 full-text search |
| Documents | unpdf (PDF) and mammoth (Word) for CV import |
| Validation and security | zod schemas on every IPC channel, Electron safeStorage (Keychain on macOS, DPAPI on Windows) for API keys |
| Testing | Vitest unit tests |

## Develop

```bash
nvm use            # Node 24
npm install
npm run dev
npm run typecheck && npm test && npm run build
CSC_IDENTITY_AUTO_DISCOVERY=false npm run dist:all   # unsigned x64 DMG and Windows installer in release/
```

Use live assistance only with the consent of everyone in the conversation and the permission of the interviewer or employer.
