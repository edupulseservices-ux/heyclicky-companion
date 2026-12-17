import { useEffect, useState } from 'react';
import {
  AccentColor,
  AppSettings,
  AppSnapshot,
  PrivacyMode,
  ResponseMode,
  SecretKeyName,
  SttProviderKind,
  TtsProviderKind,
  VisionProviderKind,
} from '../../shared/types';
import { OVERLAY_PRESETS } from './overlay-presets';

type TabKey = 'companion' | 'providers' | 'privacy' | 'displays';

const HOTKEY_OPTIONS = [
  'Control+Shift+Space',
  'Control+Alt+Space',
  'F9',
  'F10',
  'Control+Shift+K',
];

const ACCENT_OPTIONS: AccentColor[] = ['orange', 'red', 'green', 'blue', 'yellow'];

export function ControlCenter() {
  const [snap, setSnap] = useState<AppSnapshot | null>(null);
  const [tab, setTab] = useState<TabKey>('companion');
  const [promptInput, setPromptInput] = useState('');
  const [includeScreen, setIncludeScreen] = useState(true);
  const [newBlockedPattern, setNewBlockedPattern] = useState('');
  const [secretDrafts, setSecretDrafts] = useState<Partial<Record<SecretKeyName, string>>>({});
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  useEffect(() => {
    const api = window.clickyApi;
    if (!api) return;
    void api.getSnapshot().then(setSnap);
    return api.onSnapshot(setSnap);
  }, []);

  const api = window.clickyApi;

  if (!api) {
    return (
      <div className="dot-grid-bg" style={{ minHeight: '100vh', padding: 32 }}>
        <h1>Clicky Companion</h1>
        <p>Electron preload bridge not detected. Launch via `npm start` inside Electron.</p>
      </div>
    );
  }

  if (!snap) {
    return (
      <div className="dot-grid-bg" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: '#475569' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="mono-font" style={{ fontSize: 22, fontWeight: 700, marginBottom: 6 }}>^ ω ^</div>
          <div style={{ fontSize: 14 }}>loading clicky companion...</div>
        </div>
      </div>
    );
  }

  const { settings, providerStatus, displays, secrets } = snap;
  const activeDisplayId =
    settings.selectedDisplayId === 'active' ? displays[0]?.displayId ?? 'DISPLAY-1' : settings.selectedDisplayId;

  const updateSettings = async (patch: Partial<AppSettings>) => {
    const updated = await api.updateSettings(patch);
    setSnap(updated);
  };

  const handleSaveSecret = async (key: SecretKeyName) => {
    const val = (secretDrafts[key] ?? '').trim();
    if (!val) return;
    const updated = await api.setSecret(key, val);
    setSnap(updated);
    setSecretDrafts((prev) => ({ ...prev, [key]: '' }));
    setStatusBanner(`Encrypted ${key} saved to Windows DPAPI vault.`);
    setTimeout(() => setStatusBanner(null), 3500);
  };

  const handleDeleteSecret = async (key: SecretKeyName) => {
    const updated = await api.deleteSecret(key);
    setSnap(updated);
    setStatusBanner(`Removed ${key} from Windows DPAPI vault.`);
    setTimeout(() => setStatusBanner(null), 3500);
  };

  const handleSubmitPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptInput.trim()) return;
    const text = promptInput.trim();
    setPromptInput('');
    await api.submitPrompt(text, includeScreen);
  };

  const isBusy = snap.state !== 'IDLE';

  return (
    <div
      className="dot-grid-bg"
      style={{
        minHeight: '100vh',
        color: '#0f172a',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Top Bar (inspired by heyclicky.com menu bar) */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 24px',
          background: 'rgba(255, 255, 255, 0.86)',
          backdropFilter: 'blur(14px)',
          borderBottom: '1px solid #e2e8f0',
          position: 'sticky',
          top: 0,
          zIndex: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: '#111827',
              color: '#ffffff',
              display: 'grid',
              placeItems: 'center',
              fontWeight: 700,
              fontSize: 13,
            }}
            className="mono-font"
          >
            ^v^
          </div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: '-0.02em' }}>clicky companion</div>
            <div style={{ fontSize: 12, color: '#64748b' }}>
              hotkey: <span className="mono-font">{settings.hotkey}</span> · status:{' '}
              <strong>{settings.paused ? 'PAUSED' : snap.state}</strong>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="aqua-btn-blue"
            onMouseDown={() => void api.startPushToTalk()}
            onMouseUp={() => void api.stopPushToTalk()}
            onMouseLeave={() => {
              if (snap.state === 'LISTENING') void api.stopPushToTalk();
            }}
            disabled={settings.paused}
            style={{
              padding: '7px 14px',
              borderRadius: 999,
              fontSize: 13,
              fontWeight: 600,
              cursor: settings.paused ? 'not-allowed' : 'pointer',
              opacity: settings.paused ? 0.5 : 1,
            }}
          >
            {snap.state === 'LISTENING' ? '● release to send' : 'hold to talk'}
          </button>

          <button
            type="button"
            className="aqua-btn-silver"
            onClick={() => void updateSettings({ paused: !settings.paused })}
            style={{ padding: '7px 12px', borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
          >
            {settings.paused ? 'resume' : 'pause'}
          </button>

          <button
            type="button"
            className="aqua-btn-silver"
            onClick={() => void updateSettings({ muted: !settings.muted })}
            style={{ padding: '7px 12px', borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
          >
            {settings.muted ? 'unmute' : 'mute'}
          </button>

          <button
            type="button"
            className="aqua-btn-silver"
            onClick={() => void api.clearOverlay()}
            style={{ padding: '7px 12px', borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
          >
            clear overlay
          </button>

          {isBusy && (
            <button
              type="button"
              onClick={() => void api.cancelActive()}
              style={{
                padding: '7px 13px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 700,
                background: '#dc2626',
                color: '#fff',
                border: '1px solid #991b1b',
                cursor: 'pointer',
              }}
            >
              cancel (esc)
            </button>
          )}
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav
        style={{
          display: 'flex',
          gap: 6,
          padding: '10px 24px 0',
          borderBottom: '1px solid #e2e8f0',
          background: 'rgba(255,255,255,0.65)',
        }}
      >
        {(
          [
            ['companion', 'companion & overlay lab'],
            ['providers', 'providers & dpapi vault'],
            ['privacy', 'privacy, history & logs'],
            ['displays', 'displays & hotkeys'],
          ] as Array<[TabKey, string]>
        ).map(([key, label]) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              style={{
                padding: '9px 16px',
                border: 'none',
                borderBottom: active ? '2px solid #2563eb' : '2px solid transparent',
                background: 'transparent',
                color: active ? '#1d4ed8' : '#475569',
                fontWeight: active ? 700 : 500,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          );
        })}
      </nav>

      {/* Main Content */}
      <main style={{ padding: '20px 24px 32px', maxWidth: 1020, width: '100%', margin: '0 auto', display: 'grid', gap: 16 }}>
        {statusBanner && (
          <div style={{ padding: '10px 14px', borderRadius: 10, background: '#ecfdf5', border: '1px solid #86efac', color: '#166534', fontSize: 13 }}>
            {statusBanner}
          </div>
        )}

        {snap.lastError && (
          <div style={{ padding: '12px 16px', borderRadius: 12, background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: 13 }}>
            <strong>Error:</strong> {snap.lastError}
          </div>
        )}

        {/* Cloud Confirmation Gate */}
        {snap.pendingCloudConfirmation && (
          <div style={{ padding: 16, borderRadius: 14, background: '#eff6ff', border: '2px solid #3b82f6', display: 'grid', gap: 10 }}>
            <div style={{ fontWeight: 700, fontSize: 15, color: '#1e3a8a' }}>
              Confirm Cloud Transmission ({snap.pendingCloudConfirmation.provider})
            </div>
            <div style={{ fontSize: 13, color: '#1e40af' }}>
              Privacy mode is set to <strong>Cloud with confirmation</strong>. Sending{' '}
              {snap.pendingCloudConfirmation.hasScreenshot ? '1 current screenshot + ' : ''}
              your prompt ({snap.pendingCloudConfirmation.transcriptLength} chars)
              {snap.pendingCloudConfirmation.activeWindowTitle
                ? ` while "${snap.pendingCloudConfirmation.activeWindowTitle}" is active`
                : ''}
              .
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="aqua-btn-blue"
                onClick={() => void api.resolveCloudConfirmation(true, false)}
                style={{ padding: '7px 14px', borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
              >
                approve once
              </button>
              <button
                type="button"
                className="aqua-btn-silver"
                onClick={() => void api.resolveCloudConfirmation(true, true)}
                style={{ padding: '7px 14px', borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
              >
                always allow cloud
              </button>
              <button
                type="button"
                className="aqua-btn-silver"
                onClick={() => void api.resolveCloudConfirmation(false, false)}
                style={{ padding: '7px 14px', borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
              >
                decline
              </button>
            </div>
          </div>
        )}

        {/* Agent Mode Confirmation & Status Card */}
        {(snap.activeAgentProposal || snap.activeAgentStatus) && (
          <div style={{ padding: 16, borderRadius: 14, background: '#111827', color: '#f8fafc', border: '1px solid #334155', display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 700, fontSize: 15 }}>
                Agent Mode: {snap.activeAgentProposal?.title ?? snap.activeAgentStatus?.title}
              </div>
              <span className="mono-font" style={{ fontSize: 11, color: '#34d399', textTransform: 'uppercase' }}>
                {snap.activeAgentStatus?.status ?? 'proposed'}
              </span>
            </div>

            {snap.activeAgentProposal && (
              <>
                <div style={{ fontSize: 13, color: '#cbd5e1' }}>{snap.activeAgentProposal.summary}</div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: '#94a3b8' }}>
                  {snap.activeAgentProposal.steps.map((st, idx) => (
                    <li key={idx}>{st}</li>
                  ))}
                </ul>
                <div style={{ fontSize: 12, color: '#fcd34d' }}>
                  Allowlisted impact: {snap.activeAgentProposal.estimatedImpact}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => void api.approveAgent(snap.activeAgentProposal?.id)}
                    style={{
                      padding: '7px 14px',
                      borderRadius: 999,
                      background: '#10b981',
                      color: '#06281e',
                      fontWeight: 700,
                      fontSize: 13,
                      border: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    approve & run agent
                  </button>
                  <button
                    type="button"
                    onClick={() => void api.dismissAgent()}
                    style={{
                      padding: '7px 14px',
                      borderRadius: 999,
                      background: '#334155',
                      color: '#f8fafc',
                      fontWeight: 600,
                      fontSize: 13,
                      border: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    dismiss
                  </button>
                </div>
              </>
            )}

            {snap.activeAgentStatus && !snap.activeAgentProposal && (
              <div style={{ display: 'grid', gap: 8 }}>
                <div style={{ fontSize: 13, color: '#cbd5e1' }}>{snap.activeAgentStatus.detail}</div>
                {snap.activeAgentStatus.outputPreview && (
                  <pre
                    className="mono-font"
                    style={{
                      margin: 0,
                      padding: 10,
                      borderRadius: 8,
                      background: '#0f172a',
                      color: '#e2e8f0',
                      fontSize: 11,
                      maxHeight: 160,
                      overflow: 'auto',
                    }}
                  >
                    {snap.activeAgentStatus.outputPreview}
                  </pre>
                )}
                {snap.activeAgentStatus.outputPath && (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => void api.openWorkspaceFolder(settings.agentWorkspaceDir)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 999,
                        background: '#2563eb',
                        color: '#fff',
                        border: 'none',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      open workspace folder
                    </button>
                    <button
                      type="button"
                      onClick={() => void api.dismissAgent()}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 999,
                        background: '#334155',
                        color: '#fff',
                        border: 'none',
                        fontSize: 12,
                        cursor: 'pointer',
                      }}
                    >
                      close
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 1: Companion & Overlay Lab */}
        {tab === 'companion' && (
          <>
            {/* Quick Provider Status Strip */}
            <section style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
              {[
                { label: 'Vision Model', info: providerStatus.vision },
                { label: 'Transcription (STT)', info: providerStatus.stt },
                { label: 'Voice Output (TTS)', info: providerStatus.tts },
              ].map((card) => (
                <div
                  key={card.label}
                  style={{
                    padding: 14,
                    borderRadius: 14,
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 2px 10px rgba(15,23,42,0.03)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: '#64748b' }}>{card.label}</span>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: card.info.ready ? '#dcfce7' : '#fef3c7',
                        color: card.info.ready ? '#166534' : '#92400e',
                      }}
                    >
                      {card.info.isLocal ? 'Local' : 'Cloud'} · {card.info.ready ? 'Ready' : 'Setup'}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{card.info.detail}</div>
                </div>
              ))}
            </section>

            {/* Prompt Box */}
            <section style={{ padding: 18, borderRadius: 16, background: '#ffffff', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>ask clicky anything about your screen</div>
              <form onSubmit={(e) => void handleSubmitPrompt(e)} style={{ display: 'grid', gap: 10 }}>
                <div style={{ display: 'flex', gap: 10 }}>
                  <input
                    type="text"
                    value={promptInput}
                    onChange={(e) => setPromptInput(e.target.value)}
                    placeholder={`Hold ${settings.hotkey} to speak, or type a question (e.g. "where do I click?" or "clicky agent: research top AI tools as CSV")`}
                    style={{
                      flex: 1,
                      padding: '10px 14px',
                      borderRadius: 12,
                      border: '1px solid #cbd5e1',
                      fontSize: 14,
                      outline: 'none',
                    }}
                  />
                  <button
                    type="submit"
                    className="aqua-btn-blue"
                    disabled={!promptInput.trim() || settings.paused}
                    style={{ padding: '10px 18px', borderRadius: 12, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
                  >
                    ask
                  </button>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: '#475569' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={includeScreen}
                      onChange={(e) => setIncludeScreen(e.target.checked)}
                    />
                    Capture active display once on submit ({activeDisplayId})
                  </label>
                  <span>Privacy mode: <strong>{settings.privacyMode.replace(/_/g, ' ')}</strong></span>
                </div>
              </form>

              {snap.lastResponse && (
                <div style={{ marginTop: 14, padding: 14, borderRadius: 12, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: 4 }}>
                    Last Response ({snap.lastResponse.mode})
                  </div>
                  <div style={{ fontSize: 14, lineHeight: 1.5 }}>{snap.lastResponse.answer}</div>
                </div>
              )}
            </section>

            {/* Spatial Overlay Graphics Test Lab */}
            <section style={{ padding: 18, borderRadius: 16, background: '#ffffff', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>spatial overlay graphics test lab</div>
                  <div style={{ fontSize: 12, color: '#64748b' }}>
                    Test click-through pointers, chalk drawings, custom vector flowcharts, handwritten sticky notes, and 3D schematics locally (no AI call).
                  </div>
                </div>
                <button
                  type="button"
                  className="aqua-btn-silver"
                  onClick={() => void api.clearOverlay()}
                  style={{ padding: '6px 12px', borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                >
                  clear screen
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                {OVERLAY_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="aqua-btn-silver"
                    onClick={() => {
                      const built = preset.build(activeDisplayId);
                      void api.testOverlay(built.bundle, built.label);
                    }}
                    style={{
                      textAlign: 'left',
                      padding: 12,
                      borderRadius: 12,
                      cursor: 'pointer',
                      display: 'grid',
                      gap: 4,
                    }}
                  >
                    <span style={{ fontSize: 13, fontWeight: 700 }}>{preset.name}</span>
                    <span style={{ fontSize: 11, color: '#475569' }}>{preset.subtitle}</span>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}

        {/* TAB 2: Providers & DPAPI Vault */}
        {tab === 'providers' && (
          <div style={{ display: 'grid', gap: 16 }}>
            <section style={{ padding: 18, borderRadius: 16, background: '#ffffff', border: '1px solid #e2e8f0', display: 'grid', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ fontSize: 15, fontWeight: 700 }}>vision, speech-to-text & voice providers</div>
                <button
                  type="button"
                  className="aqua-btn-silver"
                  onClick={() => void api.refreshProviders().then(setSnap)}
                  style={{ padding: '6px 12px', borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                >
                  refresh ollama
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 600 }}>
                  Vision Assistant Provider
                  <select
                    value={settings.visionProvider}
                    onChange={(e) => void updateSettings({ visionProvider: e.target.value as VisionProviderKind })}
                    style={{ padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }}
                  >
                    <option value="openai">OpenAI Vision (Cloud BYOK)</option>
                    <option value="anthropic">Anthropic Claude (Cloud BYOK)</option>
                    <option value="gemini">Google Gemini (Cloud BYOK)</option>
                    <option value="groq">Groq Vision (Cloud BYOK)</option>
                    <option value="ollama">Ollama Local Vision</option>
                  </select>
                </label>

                <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 600 }}>
                  Speech-to-Text (STT)
                  <select
                    value={settings.sttProvider}
                    onChange={(e) => void updateSettings({ sttProvider: e.target.value as SttProviderKind })}
                    style={{ padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }}
                  >
                    <option value="local_whisper">Local Whisper CLI / faster-whisper</option>
                    <option value="openai_whisper">OpenAI Whisper API (Cloud BYOK)</option>
                    <option value="assemblyai">AssemblyAI (Cloud BYOK)</option>
                  </select>
                </label>

                <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 600 }}>
                  Text-to-Speech (TTS)
                  <select
                    value={settings.ttsProvider}
                    onChange={(e) => void updateSettings({ ttsProvider: e.target.value as TtsProviderKind })}
                    style={{ padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }}
                  >
                    <option value="windows_sapi">Windows Offline SAPI (David / Zira)</option>
                    <option value="elevenlabs">ElevenLabs (Cloud BYOK)</option>
                    <option value="openai_tts">OpenAI TTS (Cloud BYOK)</option>
                    <option value="none">Disabled (Text + Overlay only)</option>
                  </select>
                </label>
              </div>

              {settings.visionProvider === 'groq' && (
                <div style={{ fontSize: 12, color: '#92400e', background: '#fffbeb', padding: 10, borderRadius: 8 }}>
                  Groq processes screenshots in the cloud. Choose Cloud with Confirmation in the Privacy tab to allow each request.
                </div>
              )}

              {/* Model Configuration */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <label style={{ display: 'grid', gap: 5, fontSize: 12 }}>
                  <span>Ollama Model (Detected vision models: {providerStatus.ollamaVisionModels.join(', ') || 'none'})</span>
                  <input
                    type="text"
                    value={settings.ollamaModel}
                    onChange={(e) => void updateSettings({ ollamaModel: e.target.value })}
                    style={{ padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }}
                  />
                </label>
                <label style={{ display: 'grid', gap: 5, fontSize: 12 }}>
                  <span>Windows SAPI Voice</span>
                  <select
                    value={settings.windowsTtsVoice}
                    onChange={(e) => void updateSettings({ windowsTtsVoice: e.target.value })}
                    style={{ padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }}
                  >
                    <option value="Microsoft Zira Desktop">Microsoft Zira Desktop</option>
                    <option value="Microsoft David Desktop">Microsoft David Desktop</option>
                  </select>
                </label>
                <label style={{ display: 'grid', gap: 5, fontSize: 12 }}>
                  <span>OpenAI Model</span>
                  <input
                    type="text"
                    value={settings.openaiModel}
                    onChange={(e) => void updateSettings({ openaiModel: e.target.value })}
                    style={{ padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }}
                  />
                </label>
                <label style={{ display: 'grid', gap: 5, fontSize: 12 }}>
                  <span>Anthropic / Gemini Model</span>
                  <input
                    type="text"
                    value={settings.visionProvider === 'gemini' ? settings.geminiModel : settings.anthropicModel}
                    onChange={(e) =>
                      void updateSettings(
                        settings.visionProvider === 'gemini'
                          ? { geminiModel: e.target.value }
                          : { anthropicModel: e.target.value },
                      )
                    }
                    style={{ padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }}
                  />
                </label>
                <label style={{ display: 'grid', gap: 5, fontSize: 12 }}>
                  <span>Groq Vision Model</span>
                  <input
                    type="text"
                    value={settings.groqModel}
                    onChange={(e) => void updateSettings({ groqModel: e.target.value })}
                    style={{ padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }}
                  />
                </label>
              </div>
            </section>

            {/* DPAPI Secret Vault */}
            <section style={{ padding: 18, borderRadius: 16, background: '#ffffff', border: '1px solid #e2e8f0', display: 'grid', gap: 12 }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>windows dpapi encrypted secret vault</div>
                <div style={{ fontSize: 12, color: '#64748b' }}>
                  Keys are encrypted using your Windows CurrentUser DPAPI profile (`ProtectedData`) and never written to settings.json or logs.
                </div>
              </div>

              {(
                [
                  ['openai_api_key', 'OpenAI API Key'],
                  ['anthropic_api_key', 'Anthropic API Key'],
                  ['gemini_api_key', 'Google Gemini API Key'],
                  ['groq_api_key', 'Groq API Key'],
                  ['assemblyai_api_key', 'AssemblyAI API Key'],
                  ['elevenlabs_api_key', 'ElevenLabs API Key'],
                ] as Array<[SecretKeyName, string]>
              ).map(([keyName, label]) => (
                <div key={keyName} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 170, fontSize: 13, fontWeight: 600 }}>{label}</div>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: 999,
                      background: secrets[keyName] ? '#dcfce7' : '#f1f5f9',
                      color: secrets[keyName] ? '#166534' : '#475569',
                      width: 90,
                      textAlign: 'center',
                    }}
                  >
                    {secrets[keyName] ? 'Stored' : 'Not set'}
                  </span>
                  <input
                    type="password"
                    value={secretDrafts[keyName] ?? ''}
                    onChange={(e) => setSecretDrafts((p) => ({ ...p, [keyName]: e.target.value }))}
                    placeholder="Enter new key to encrypt & save..."
                    style={{ flex: 1, padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
                  />
                  <button
                    type="button"
                    className="aqua-btn-blue"
                    onClick={() => void handleSaveSecret(keyName)}
                    style={{ padding: '7px 12px', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                  >
                    save
                  </button>
                  {secrets[keyName] && (
                    <button
                      type="button"
                      className="aqua-btn-silver"
                      onClick={() => void handleDeleteSecret(keyName)}
                      style={{ padding: '7px 10px', borderRadius: 8, fontSize: 12, cursor: 'pointer' }}
                    >
                      remove
                    </button>
                  )}
                </div>
              ))}
            </section>
          </div>
        )}

        {/* TAB 3: Privacy, History & Logs */}
        {tab === 'privacy' && (
          <div style={{ display: 'grid', gap: 16 }}>
            <section style={{ padding: 18, borderRadius: 16, background: '#ffffff', border: '1px solid #e2e8f0', display: 'grid', gap: 12 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>privacy & capture controls</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                {(
                  [
                    ['local_only', 'Local Only', 'Blocks all cloud vision, STT, TTS, and web requests.'],
                    ['cloud_with_confirmation', 'Cloud with Confirmation', 'Asks your explicit approval before sending any screen or voice data to a cloud provider.'],
                    ['cloud_allowed', 'Cloud Allowed (Push-to-Talk)', 'Sends only after you press the push-to-talk hotkey or submit prompt.'],
                  ] as Array<[PrivacyMode, string, string]>
                ).map(([mode, title, desc]) => {
                  const active = settings.privacyMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => void updateSettings({ privacyMode: mode })}
                      style={{
                        textAlign: 'left',
                        padding: 12,
                        borderRadius: 12,
                        border: active ? '2px solid #2563eb' : '1px solid #cbd5e1',
                        background: active ? '#eff6ff' : '#ffffff',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 700 }}>{title}</div>
                      <div style={{ fontSize: 11, color: '#475569', marginTop: 4 }}>{desc}</div>
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', paddingTop: 6 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={settings.launchAtStartup}
                    onChange={(e) => void updateSettings({ launchAtStartup: e.target.checked })}
                  />
                  Launch quietly in tray at Windows sign-in
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={settings.saveHistoryOptIn}
                    onChange={(e) => void updateSettings({ saveHistoryOptIn: e.target.checked })}
                  />
                  Save text conversation summaries locally (screenshots & raw audio are never saved)
                </label>
              </div>
            </section>

            {/* Blocked Apps */}
            <section style={{ padding: 18, borderRadius: 16, background: '#ffffff', border: '1px solid #e2e8f0', display: 'grid', gap: 10 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>never-capture sensitive windows blocklist</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  value={newBlockedPattern}
                  onChange={(e) => setNewBlockedPattern(e.target.value)}
                  placeholder="Add window title or process keyword (e.g. bank, signal, keepass)..."
                  style={{ flex: 1, padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
                />
                <button
                  type="button"
                  className="aqua-btn-blue"
                  onClick={() => {
                    const kw = newBlockedPattern.trim().toLowerCase();
                    if (!kw) return;
                    if (!settings.blockedAppPatterns.includes(kw)) {
                      void updateSettings({ blockedAppPatterns: [...settings.blockedAppPatterns, kw] });
                    }
                    setNewBlockedPattern('');
                  }}
                  style={{ padding: '8px 14px', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                >
                  add rule
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {settings.blockedAppPatterns.map((pat) => (
                  <span
                    key={pat}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 10px',
                      borderRadius: 999,
                      background: '#f1f5f9',
                      border: '1px solid #cbd5e1',
                      fontSize: 12,
                    }}
                  >
                    {pat}
                    <button
                      type="button"
                      onClick={() =>
                        void updateSettings({
                          blockedAppPatterns: settings.blockedAppPatterns.filter((p) => p !== pat),
                        })
                      }
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 700, color: '#64748b' }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </section>

            {/* Opt-In History & Redacted Diagnostics */}
            <section style={{ padding: 18, borderRadius: 16, background: '#ffffff', border: '1px solid #e2e8f0', display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ fontSize: 15, fontWeight: 700 }}>redacted diagnostics ({snap.logs.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="aqua-btn-silver"
                    onClick={() => void api.clearHistory().then(setSnap)}
                    style={{ padding: '5px 10px', borderRadius: 8, fontSize: 12, cursor: 'pointer' }}
                  >
                    clear history ({snap.history.length})
                  </button>
                  <button
                    type="button"
                    className="aqua-btn-silver"
                    onClick={() => void api.clearLogs().then(setSnap)}
                    style={{ padding: '5px 10px', borderRadius: 8, fontSize: 12, cursor: 'pointer' }}
                  >
                    clear logs
                  </button>
                </div>
              </div>
              <div
                className="mono-font"
                style={{
                  maxHeight: 200,
                  overflow: 'auto',
                  background: '#0f172a',
                  color: '#e2e8f0',
                  borderRadius: 10,
                  padding: 12,
                  fontSize: 11,
                  lineHeight: 1.5,
                }}
              >
                {snap.logs.length === 0
                  ? 'No diagnostic entries.'
                  : snap.logs
                      .slice(-40)
                      .map((l) => `[${l.timestamp.slice(11, 19)}] [${l.level.toUpperCase()}] [${l.component}] ${l.message}`)
                      .join('\n')}
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: Displays & Hotkeys */}
        {tab === 'displays' && (
          <div style={{ display: 'grid', gap: 16 }}>
            <section style={{ padding: 18, borderRadius: 16, background: '#ffffff', border: '1px solid #e2e8f0', display: 'grid', gap: 12 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>displays & dpi coordinate geometry</div>
              <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 600, maxWidth: 340 }}>
                Target Display for Capture & Overlay
                <select
                  value={settings.selectedDisplayId}
                  onChange={(e) => void updateSettings({ selectedDisplayId: e.target.value })}
                  style={{ padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }}
                >
                  <option value="active">Active Display (under mouse cursor)</option>
                  {displays.map((d) => (
                    <option key={d.displayId} value={d.displayId}>
                      {d.displayId} — {d.label} ({d.pixelSize.width}x{d.pixelSize.height} @ {d.scaleFactor}x)
                    </option>
                  ))}
                </select>
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
                {displays.map((d) => (
                  <div key={d.displayId} style={{ padding: 12, borderRadius: 12, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: 12 }}>
                    <div style={{ fontWeight: 700 }}>{d.displayId} · {d.label}</div>
                    <div className="mono-font" style={{ color: '#475569', marginTop: 4 }}>
                      DIP: {d.bounds.width}×{d.bounds.height} at ({d.bounds.x}, {d.bounds.y})
                    </div>
                    <div className="mono-font" style={{ color: '#475569' }}>
                      Pixels: {d.pixelSize.width}×{d.pixelSize.height} · Scale: {d.scaleFactor}x
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section style={{ padding: 18, borderRadius: 16, background: '#ffffff', border: '1px solid #e2e8f0', display: 'grid', gap: 14 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>hotkeys & buddy appearance</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 600 }}>
                  Push-to-Talk Hotkey
                  <select
                    value={settings.hotkey}
                    onChange={(e) => void updateSettings({ hotkey: e.target.value })}
                    style={{ padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }}
                  >
                    {HOTKEY_OPTIONS.map((hk) => (
                      <option key={hk} value={hk}>
                        {hk}
                      </option>
                    ))}
                  </select>
                </label>

                <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 600 }}>
                  Response Mode
                  <select
                    value={settings.responseMode}
                    onChange={(e) => void updateSettings({ responseMode: e.target.value as ResponseMode })}
                    style={{ padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }}
                  >
                    <option value="both">Text + Voice + Overlay</option>
                    <option value="text">Text + Overlay Only</option>
                    <option value="voice">Voice + Overlay Only</option>
                  </select>
                </label>

                <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 600 }}>
                  Pointer Accent Color
                  <select
                    value={settings.accentColor}
                    onChange={(e) => void updateSettings({ accentColor: e.target.value as AccentColor })}
                    style={{ padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }}
                  >
                    {ACCENT_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={settings.cursorBuddyEnabled}
                  onChange={(e) => void updateSettings({ cursorBuddyEnabled: e.target.checked })}
                />
                Show 5-bar waveform buddy next to mouse cursor while listening / speaking
              </label>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
