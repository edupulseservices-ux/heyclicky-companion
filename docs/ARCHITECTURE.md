# Architecture — Doom Companion (Windows-First)

## Core Process & Subsystem Boundaries
1. **Electron Main Process (`electron/main.ts`)**:
   - Single-instance mutex (`app.requestSingleInstanceLock`).
   - Tray-resident shell (`TrayIconController`) with optional Windows login startup (`applyStartupSetting`).
   - Scoped Win32 `WH_KEYBOARD_LL` push-to-talk hook (`HotkeyManager`) with zero idle polling and clean shutdown unregistration.
2. **Orchestrator (`electron/core/companion-orchestrator.ts`)**:
   - Single authoritative state machine: `IDLE -> LISTENING -> TRANSCRIBING -> CAPTURING -> THINKING -> POINTING / SPEAKING -> IDLE` (plus `AGENT_PLANNING` / `AGENT_EXECUTING` and `CLEANUP`).
   - Every session has a UUID, bounded timeouts, and a `CancellationCoordinator` `AbortController`.
3. **Screen & Coordinate Grounding (`electron/screen/`)**:
   - `DisplayCatalog` enumerates virtual-desktop DIP rectangles and scale factors across all monitors.
   - `WindowsScreenCapture` captures once per explicit interaction via `desktopCapturer` and honors `SensitiveWindowPolicy`.
   - `CoordinateMapper` converts normalized `[0.0, 1.0]` coordinates into capture pixels and display-local DIPs, rejecting `NaN`, `Infinity`, out-of-range coordinates, or missing displays.
4. **Spatial Overlay (`electron/overlay/overlay-manager.ts`, `src/overlay/OverlayView.tsx`)**:
   - Transparent, topmost, non-activating, click-through `BrowserWindow` (`setIgnoreMouseEvents(true, { forward: true })`, `focusable: false`).
   - Renders top-center status pill, cursor-adjacent 5-bar waveform, glowing triangle pointers, animated arrows, dashed boxes, chalk drawings, handwritten sticky notes (including multiline worked solutions), custom node-and-edge SVG diagrams, and Three.js 3D schematics assembled from validated primitives with labeled callouts.
5. **Providers (`electron/providers/`)**:
   - Swappable interfaces (`ITranscriptionProvider`, `IAssistantProvider`, `ITtsProvider`, `IAgentRunner`).
   - Vision: OpenAI, Anthropic, Google Gemini, Groq, Local Ollama (verified for vision capability via `/api/tags` + `/api/show`).
   - STT: Local Whisper / `faster-whisper`, OpenAI Whisper, AssemblyAI.
   - TTS: Windows Offline SAPI (`System.Speech`), ElevenLabs, OpenAI TTS.
6. **Storage & Diagnostics (`electron/storage/`, `electron/diagnostics/`)**:
   - `DpapiSecretStore` encrypts API keys per Windows user via `ProtectedData.Protect`.
   - `SettingsRepository` validates/migrates settings and strips any secret keys.
   - `SessionRepository` persists short text summaries only when `saveHistoryOptIn` is enabled.
   - `RedactedLogger` strips API keys, bearer tokens, transcripts, and base64 image blobs.
