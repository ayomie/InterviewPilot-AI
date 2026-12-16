# Install and set up InterviewPilot AI

## Requirements

- A Mac with an Intel processor (this build is x64). Apple Silicon Macs can run it through Rosetta 2.
- macOS 14.2 or later for native system-audio capture. On older macOS use the BlackHole fallback.
- A Deepgram API key (speech-to-text) and an Anthropic API key (answers). Both are paid per use.

## 1. Install the app

1. Open `InterviewPilot AI-0.1.0.dmg` and drag **InterviewPilot AI** into **Applications**.
2. This build is **not signed or notarised** (no Apple Developer ID was used). The first time, macOS will refuse to
   open it normally. Either:
   - In Finder, right-click **InterviewPilot AI** in Applications, choose **Open**, then **Open** again; or
   - Open **System Settings › Privacy & Security**, scroll to the message about InterviewPilot AI and click **Open Anyway**.
3. After the first launch it opens normally.

### Unsigned build versus signed and notarised build

| | Unsigned (this build) | Signed and notarised |
| --- | --- | --- |
| First launch | Needs right-click › Open or "Open Anyway" | Opens normally |
| Gatekeeper | Shows "cannot verify the developer" | Verified developer |
| Permissions | Granted to the app, but macOS may ask again after each update because the identity is not stable | Remembered across updates |
| What is needed to produce it | Nothing | An Apple Developer ID certificate, then `CSC_LINK`/`CSC_KEY_PASSWORD` and notarisation credentials for electron-builder |

## 2. macOS permissions

InterviewPilot asks for two permissions. Choose them yourself in the macOS dialogs.

| Permission | Why | Where to change it |
| --- | --- | --- |
| **Microphone** | Transcribe your own voice (mock interviews, and "You" in live sessions) | System Settings › Privacy & Security › Microphone |
| **Screen & System Audio Recording › System Audio Recording Only** | Capture the meeting audio (the interviewer) from Zoom, Teams or the browser | System Settings › Privacy & Security › Screen & System Audio Recording |

Full screen recording is **not** needed; only "System Audio Recording Only". If system audio stays silent after you
allow it, quit and reopen the app. Audio Configuration has buttons that open both settings panes.

## 3. API keys

1. Anthropic: create a key at https://console.anthropic.com/settings/keys
2. Deepgram: create a key at https://console.deepgram.com/
3. In the app, open **Settings › API Keys** (or the onboarding "Connect APIs" step), paste each key and click **Save**.
   The app tests the key straight away.

Keys are encrypted with Electron safeStorage, whose key lives in your macOS Keychain. They are used only by the app's
background process and can never be read back by the app window. macOS may ask once whether InterviewPilot may use
its Keychain item; choose **Always Allow** to avoid being asked again.

## 4. Audio setup

- **Recommended: Mac System Audio.** Works with laptop speakers and with wired, USB or Bluetooth headphones, because it
  captures the sound before it reaches the output device.
- **Fallback: BlackHole 2ch.** Install it (`brew install blackhole-2ch` or from existential.audio), then in
  **Audio MIDI Setup** create a **Multi-Output Device** with your headphones first and BlackHole 2ch second
  (tick drift correction for BlackHole). Use that Multi-Output Device as your Mac's output (or Zoom/Teams speaker),
  and pick BlackHole 2ch as the system audio source in Audio Configuration.
- Use **Settings › Audio Configuration › Start audio test** to check both levels before an interview.

## Windows

`release/InterviewPilot AI Setup 0.1.0.exe` installs the app for the current user (x64, Windows 10 or 11).

1. Run the installer. It is not code-signed, so Windows SmartScreen shows "Windows protected your PC". Click **More info**, then **Run anyway**.
2. Choose the install folder and finish. A desktop shortcut is created.
3. Add your own Deepgram and Anthropic keys in onboarding. They are encrypted with Windows (DPAPI) protected storage for your user account.
4. Meeting audio is captured natively (WASAPI loopback). No virtual audio device is needed. Allow microphone access if Windows asks (Settings > Privacy & security > Microphone, with "Let desktop apps access your microphone" on).

Differences from macOS:
- The main window keeps the normal Windows title bar. Transparent mode makes the whole window see-through with the opacity slider; panel-only transparency applies in the Focus window.
- The Focus window is frameless, with its own minimise and close buttons. Drag it by its top bar.
- The Windows build is produced on a Mac and has not yet been run on a Windows PC. Please report anything that behaves differently.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| "cannot be opened because the developer cannot be verified" | Right-click › Open, or Privacy & Security › Open Anyway (see above). |
| System audio level never moves | Allow System Audio Recording Only for InterviewPilot AI, quit and reopen. Play a video to test. If it still fails, use BlackHole. |
| Microphone level never moves | Allow Microphone access, check the selected input in Audio Configuration, and check the input volume in macOS Sound settings. |
| Your own words appear as "Interviewer" | Only happens if your voice comes out of the speakers (for example a test video of yourself). Normal speech goes to the mic channel. |
| The interviewer's words appear as "You" | Speaker sound is reaching the microphone. The app drops most of this automatically; headphones remove it completely. |
| "Deepgram rejected the API key" / "Anthropic rejected the key" | Re-enter the key in Settings › API Keys. Check that the account has credit. |
| Transcript stops and reconnects | Network interruption. The app reconnects automatically and shows the reconnect count on the Live screen. |
| Answers say "Gap:" every time | Nothing in your knowledge base is verified yet. Review and verify items in My CV, My Experience and Knowledge Base. |
| Want to start again | Settings › Privacy & Data › Delete everything. Keys are kept until you remove them in API Keys. |

Data location: `~/Library/Application Support/InterviewPilot AI/` (SQLite database and encrypted keys).
