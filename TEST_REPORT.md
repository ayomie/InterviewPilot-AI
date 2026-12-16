# InterviewPilot AI — test report

Date: 16 December 2026 · Machine: MacBook Pro, Intel Core i7-9750H (x86_64), macOS 15.8.3 · Electron 45.7.
Everything in "Automated" and "Measured live" was actually run. Anything not run is listed under "Not yet verified".

## Automated checks

| Check | Result |
| --- | --- |
| `npm run typecheck` (main, preload, renderer, shared) | Pass, 0 errors |
| `npm test` (vitest) | **103 passed**, 0 failed, 10 files |
| `npm run build` (electron-vite production bundle) | Pass |

| Test file | Tests | Covers |
| --- | --- | --- |
| ipc.test.ts | 21 | Preload allow-list matches the schemas, no channel returns a secret, invalid payloads rejected, allowed origins |
| deepgram.test.ts | 17 | Flux v2 and Nova-3 URL building, TurnInfo/Results parsing, reconnect, auth failure, keep-alive |
| questions.test.ts | 13 | Question detection, categories, multi-part, follow-ups, similarity |
| ai.test.ts | 12 | Server-side fallback params, speculative answer kept/cancelled, duplicate guard, manual cancel, missing key, non-questions ignored |
| knowledge.test.ts | 12 | Real DOCX and PDF fixtures, type checks, duplicate documents, verify rules, verified-only retrieval, FTS search |
| audio.test.ts | 11 | Resampling, Int16 conversion, levels, WAV writer |
| transcription-service.test.ts | 7 | Speaker labels, duplicate finals, mic echo (before and after the interviewer channel, sentence fragments), read-aloud mock questions |
| audio-session.test.ts | 4 | Frame fan-out, stats, diagnostic recording |
| db.test.ts | 3 | Migrations, settings validation, foreign keys |
| secrets.test.ts | 3 | Encrypted round trip with no plaintext on disk, status never returns the key, refuses without encryption |

## Measured live (standalone Electron app, real Deepgram and Anthropic keys)

Setup: native macOS system-audio capture plus the MacBook microphone, Deepgram Flux, Claude Haiku 5.5 (fast) and
Claude Opus 5.5 at low effort with server-side fallbacks (deep). Interviewer questions were spoken by the macOS
`say` voice through the laptop speakers, so they arrived exactly as meeting audio would.

| Question (spoken) | Detected as | Answer format and model | Speech end → transcript | Question → first answer words | Full answer |
| --- | --- | --- | --- | --- | --- |
| Why do you want to work for our organisation? | motivational | Concise · Haiku 5.5 | 417 ms | 556 ms | 2.0 s |
| Difference between a left join and an inner join in SQL | technical | Technical · Opus 5.5 | 417 ms | 1,425 ms | 6.0 s |
| A time your team disagreed about an approach | behavioural | STAR · Haiku 5.5 | 719–912 ms | 649–680 ms | 2.9–3.4 s |
| A stakeholder who keeps changing requirements | situational | Scenario · Opus 5.5 | 991–1,015 ms | 1,643–1,660 ms | 5.6–6.2 s |
| Learning a new technology quickly | behavioural | STAR · Haiku 5.5 | 947 ms | 825 ms | 3.1 s |
| What a p-value tells you, and its limitations | general (split in two turns) | Concise · Haiku 5.5 | 625–839 ms | 527–977 ms | 1.6–2.3 s |
| Explaining a technical result to a non-technical audience | behavioural | STAR · Haiku 5.5 | 1,247 ms | 574 ms | 3.0 s |

Summary: speech end → final transcript **0.4–1.25 s**; first answer words **0.5–1.0 s** on the fast model and
**1.4–1.7 s** on Opus at low effort. Earlier, Opus at medium effort took 3.8 s to first words, which is why low is the default.

Behaviour confirmed in the same runs:
- With no verified experience in the knowledge base, every answer opened with "Gap:" and gave an honest
  structure or theoretical answer instead of inventing an example. No fabricated employers, dates or figures were seen.
- Detected questions, answers, token usage and latency were stored and shown in History; Stop opened the Session Summary.
- Compact window opened always-on-top and mirrored the transcript and answer of the running session.
- Mock interview: Claude wrote 6 questions, the first was read aloud, a spoken answer was transcribed under
  "My Answer", and ending the mock produced a scored evaluation. Scores came only from answered questions; a live
  session with no candidate speech was reported as "Not scored" rather than given a number.
- Every one of the 16 screens opened with no console errors or exceptions.

Issues found by these runs and fixed:
- The microphone sometimes finished transcribing the interviewer's voice (from the laptop speakers) before the system
  channel did, so it appeared as "You". Mic turns are now held for 1.5 s and dropped if they match, or are a fragment of,
  the interviewer's turn. Re-tested live: no echo turns.
- Mock questions read aloud were transcribed as the user's answer. They are now ignored for 60 s. Re-tested live.
- Validation types: callers can now omit fields that have defaults.

Known behaviour, not a defect:
- Flux sometimes ends a turn at a pause inside a long question ("What does a p-value tell you? … and what are its
  limitations?"). The first answer is cancelled and the second is generated with the first part as context, so the
  final answer covers both parts.
- A genuine reply that is 90% a repeat of the interviewer's words while you use laptop speakers can be dropped as echo.
  With headphones there is no echo and nothing is dropped.

## Not yet verified (needs you, or hardware not on this Mac)

- [ ] A real Zoom and Microsoft Teams call, with wired and with Bluetooth headphones (native capture is designed to work
      with headphones because it taps the output before the device; only laptop speakers were tested here).
- [ ] Your own voice through the microphone in a live session (the test answer above came from a synthetic voice).
- [ ] BlackHole fallback (not installed on this Mac).
- [ ] Diagnostic 5-second WAV export from Audio Configuration.
- [ ] Import of your real CV, and verifying your own experience items so answers can use them.
- [ ] Permission prompts for the packaged app under its own identity (Phase 8).
