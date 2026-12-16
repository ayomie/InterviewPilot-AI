# InterviewPilot AI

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

## Develop

```bash
nvm use            # Node 24
npm install
npm run dev
npm run typecheck && npm test && npm run build
CSC_IDENTITY_AUTO_DISCOVERY=false npm run dist:all   # unsigned x64 DMG and Windows installer in release/
```

Use live assistance only with the consent of everyone in the conversation and the permission of the interviewer or employer.
