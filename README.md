# Doom Companion

> This is a Windows desktop companion that can answer questions using an optional screen capture, voice input, and visual overlays.

Built by **EduPulse Technologies**, a student-led technology initiative. The app and its AI-generated answers are experimental: models can make mistakes, misread screenshots, or omit a useful visual. Always verify important answers, especially technical, medical, financial, or safety-related advice.

## What it does

- Accepts typed questions or push-to-talk speech.
- Can capture the active display once for a request when screen capture is enabled.
- Returns text and optional speech, with on-screen pointers, arrows, boxes, drawings, sticky notes for explanations and worked solutions, custom 2D flowcharts, or context-aware 3D models assembled from validated primitives.
- Supports OpenAI, Anthropic, Google Gemini, Groq, and local Ollama vision providers.
- Supports local Whisper, OpenAI Whisper, or AssemblyAI speech recognition, and Windows SAPI, OpenAI, or ElevenLabs speech output.
- Includes an optional agent workflow for supported research/file tasks. It asks for approval before execution.
- Includes an overlay test lab whose presets demonstrate graphics without making an AI request.

The overlay is a visual aid, not a guarantee of correct object recognition or a fully general-purpose diagramming system. 3D models are generated from the visible context when they materially help, with bounded geometry and labeled callouts.

## Requirements

- Windows 10 or Windows 11.
- Node.js and npm to run from source.
- A configured vision provider. Cloud providers require an API key and may charge separately; a ChatGPT subscription does not include OpenAI API usage.
- Optional: a local Ollama installation with a vision-capable model, and/or a local Whisper installation for offline speech recognition.

## Run from source

Open PowerShell in the project directory:

```powershell
npm.cmd install
npm.cmd start
```

`npm.cmd start` builds the renderer and Electron app, then launches Doom Companion. The `launch-doom.cmd` helper can also start the already-installed app from Windows Explorer or a shortcut.

For development:

```powershell
npm.cmd run dev
```

The app's desktop main process is built separately by the normal `start` and `build` scripts.

## First-time setup

1. Launch the app and open **Providers & DPAPI vault**.
2. Select a vision provider and model. For a cloud provider, enter its API key in the matching field and save it. Keys are encrypted with Windows DPAPI for the current Windows user; never commit keys or paste them into issues.
3. Configure speech-to-text and text-to-speech providers if you want voice interaction. Local Whisper must be installed separately.
4. Open **Privacy, history & logs** and choose a privacy mode:
   - **Local Only** blocks cloud vision, speech, and web requests. Configure local providers for the features you want.
   - **Cloud with Confirmation** asks before sending screen or voice data to a cloud provider.
   - **Cloud Allowed** sends data when you submit a typed prompt or use push-to-talk, subject to the screen-capture checkbox.
5. To ask about the screen, leave **Capture active display once on submit** checked. Uncheck it for a text-only question. The active display is captured once for that request.

## How to use it

### Ask by typing

Type a question in the companion tab and click **ask**. Choose whether to include a screenshot with the capture checkbox. If cloud confirmation is enabled, approve the request when prompted.

Examples:

- “Explain the main idea on this page.”
- “What does this error mean?”
- “Show me which control to use.”
- “Explain this process with a simple diagram.”
- “Solve 2x + 3 = 7 and show the steps on a sticky note.”

### Ask by voice

Hold **Ctrl+Shift+Space** (the default push-to-talk hotkey) or hold the **hold to talk** button while speaking; release to submit. **Escape** cancels an active session. Speech recognition must be configured first.

### View or clear overlays

Click **clear overlay** to dismiss current graphics. The **spatial overlay graphics test lab** includes a custom vector flowchart preset that runs locally without calling an AI provider; it demonstrates the renderer and is not generated from your screen.

### Use the optional agent workflow

Explicitly ask for a supported research or file task. Review the proposed task and its destination, then approve it before it runs. The agent workspace path is configurable in the app.

## Privacy and API costs

- The app is idle until you initiate an interaction; microphone capture and screen capture are not continuously running.
- A cloud request may include the text you submitted and, when enabled, the captured screenshot or voice data. Review the selected provider's privacy and billing terms.
- Screenshots and raw audio are not saved to conversation history. Text history is opt-in in the privacy tab.
- Sensitive-window blocklist rules can prevent capture of matching foreground apps; check and customize them for your needs.
- API keys are stored in the Windows DPAPI vault, not in this repository. Do not share API keys in screenshots, issues, or chat.
- Cloud model usage may incur separate token or audio charges. Set provider-side spending limits and review usage regularly.

## Development and checks

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
```

Architecture notes and privacy controls are documented in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and [`docs/THREAT_MODEL.md`](docs/THREAT_MODEL.md).

## Project history and attribution

This repository can provide a dated public record of the source and its development history. A repository by itself cannot verify a claim that a project is the first of its kind in a country; no such claim is made here.

For questions and bug reports, use GitHub Issues. Please do not include private screenshots, API keys, phone numbers, or school/personal contact details.

## License

No license has been selected yet. Until one is added, standard copyright applies; public visibility does not grant permission to reuse or redistribute the code.
