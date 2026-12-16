# Known limitations (version 0.1.0)

- **Unsigned build.** Gatekeeper warns on first launch and macOS may ask for permissions again after an update.
- **Intel (x64) build only.** Runs on Apple Silicon through Rosetta 2; a native arm64 or universal build is not produced yet.
- **Not yet tested in a real Zoom or Teams call, or with headphones.** Native capture was verified with laptop
  speakers and synthetic speech. See TEST_REPORT.md for the open manual checks.
- **BlackHole fallback untested** on the development Mac (BlackHole is not installed there).
- **English only.** Deepgram Flux is English; Nova-3 is configured for English.
- **Speaker labels come from the channel**, not voice recognition: everything from the system output is
  "Interviewer", everything from the microphone is "You". If you play a recording of yourself it is labelled Interviewer.
- **Echo filtering on laptop speakers** may drop a reply that repeats 90% of the interviewer's words. Headphones avoid this.
- **Long questions with pauses** can be split into two turns; the second answer uses the first part as context.
- **Scanned PDFs** have no text layer and cannot be read; run OCR first. Legacy `.doc` files are not supported.
- **The offline CV parser** relies on headings (Experience, Education, Skills…). Unusual layouts produce fewer,
  larger items; review them, or turn on Claude CV extraction.
- **Evidence Match** on Job Profiles is keyword coverage, not a judgement of suitability.
- **Mock interview questions are read with the macOS voice** through the speakers; without headphones the
  microphone may hear them (the app ignores that pickup, but very different wording can slip through).
- **No light theme.**
