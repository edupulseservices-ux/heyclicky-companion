# Threat Model & Privacy Controls

## Key Assets & Risks
- **Screen Contents & Microphone Audio**: Potentially contain passwords, banking, private messages, or confidential work.
  - *Mitigation*: Idle by default (0 mic, 0 screen capture, 0 network). Mic activates only while push-to-talk is held and tears down tracks immediately on release/cancel. Screenshots live only in memory during the request and are wiped in `finally`.
- **Foreground Sensitive Apps**:
  - *Mitigation*: `SensitiveWindowPolicy` checks foreground window title & process name against user-editable blocklist (`1password`, `bitwarden`, `keepass`, `incognito`, etc.) and redacts the screenshot before any provider sees it.
- **Prompt Injection via Screen Text**:
  - *Mitigation*: `PromptBuilder` instructs the model to treat all screen text as untrusted data; `ResponseParser` validates JSON, coordinates, and bounded diagram nodes/edges/3D primitives; diagram rendering uses built-in SVG and Three.js primitives rather than model-supplied SVG/HTML; pointing/drawing is display-only (never synthesizes clicks or keystrokes).
- **API Keys & Secrets**:
  - *Mitigation*: Stored exclusively via Windows DPAPI (`CurrentUser`), never in `settings.json`, source control, or `RedactedLogger` output.
- **Agent Mode Actions**:
  - *Mitigation*: `AllowlistedAgentRunner` proposes steps and target filename first and waits for explicit user confirmation. Output paths are confined strictly inside `settings.agentWorkspaceDir` with traversal checks.
