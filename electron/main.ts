import path from 'node:path';
import {
  BrowserWindow,
  app,
  ipcMain,
  powerMonitor,
  screen,
  shell,
} from 'electron';
import {
  AppSettings,
  ProviderStatusInfo,
  SecretKeyName,
  SpatialAnnotationBundle,
} from '../shared/types';
import { applyStartupSetting } from './app/startup-registration';
import { CompanionOrchestrator } from './core/companion-orchestrator';
import { RedactedLogger } from './diagnostics/redacted-logger';
import { HotkeyManager } from './input/hotkey-manager';
import { OverlayManager, resolveDistHtmlPath } from './overlay/overlay-manager';
import { AllowlistedAgentRunner } from './providers/agent-runner';
import {
  AssemblyAiSttProvider,
  LocalWhisperProvider,
  OpenAiWhisperProvider,
} from './providers/stt-providers';
import {
  ElevenLabsTtsProvider,
  NoOpTtsProvider,
  OpenAiTtsProvider,
  WindowsSapiTtsProvider,
} from './providers/tts-providers';
import {
  AnthropicVisionProvider,
  GeminiVisionProvider,
  GroqVisionProvider,
  OllamaVisionProvider,
  OpenAiVisionProvider,
  inspectOllamaCapabilities,
} from './providers/vision-providers';
import { DisplayCatalog } from './screen/display-catalog';
import { WindowsScreenCapture } from './screen/screen-capture';
import { DpapiSecretStore } from './storage/secret-store';
import { SessionRepository } from './storage/session-repository';
import { SettingsRepository } from './storage/settings-repository';
import { TrayIconController } from './shell/tray-controller';

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
const devUrl = process.env.VITE_DEV_SERVER_URL ?? null;
const distHtmlPath = resolveDistHtmlPath(__dirname);
const preloadPath = path.join(__dirname, 'preload.js');

let controlWindow: BrowserWindow | null = null;
let audioWorkerWindow: BrowserWindow | null = null;
let isQuitting = false;
let ttsDoneResolver: (() => void) | null = null;

function createControlWindow(): BrowserWindow {
  if (controlWindow && !controlWindow.isDestroyed()) {
    if (controlWindow.isMinimized()) controlWindow.restore();
    controlWindow.show();
    controlWindow.focus();
    return controlWindow;
  }

  const win = new BrowserWindow({
    width: 1060,
    height: 760,
    minWidth: 880,
    minHeight: 620,
    title: 'Clicky Companion',
    backgroundColor: '#f8f9fb',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (devUrl) {
    void win.loadURL(`${devUrl}#panel`);
  } else {
    void win.loadFile(distHtmlPath, { hash: 'panel' });
  }

  win.once('ready-to-show', () => {
    if (!process.argv.includes('--launch-hidden')) {
      win.show();
    }
  });

  // Keep tray-resident when user closes the Control Center window
  win.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });

  controlWindow = win;
  return win;
}

function createAudioWorkerWindow(): BrowserWindow {
  if (audioWorkerWindow && !audioWorkerWindow.isDestroyed()) {
    return audioWorkerWindow;
  }

  const win = new BrowserWindow({
    width: 240,
    height: 120,
    show: false,
    skipTaskbar: true,
    focusable: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (devUrl) {
    void win.loadURL(`${devUrl}#audio-worker`);
  } else {
    void win.loadFile(distHtmlPath, { hash: 'audio-worker' });
  }

  audioWorkerWindow = win;
  return win;
}

app.whenReady().then(async () => {
  const userDataDir = app.getPath('userData');
  const logger = new RedactedLogger(250);
  const settingsRepo = new SettingsRepository(userDataDir);
  const sessionRepo = new SessionRepository(userDataDir);
  const secretStore = new DpapiSecretStore(userDataDir);
  const initialSettings = settingsRepo.get();
  sessionRepo.loadIfOptedIn(initialSettings.saveHistoryOptIn);

  let cachedOllamaModels: string[] = [];
  let cachedOllamaVisionModels: string[] = [];

  const refreshOllamaCache = async () => {
    const res = await inspectOllamaCapabilities(settingsRepo.get().ollamaBaseUrl);
    cachedOllamaModels = res.models;
    cachedOllamaVisionModels = res.visionModels;
  };
  await refreshOllamaCache();

  let trayController: TrayIconController;
  let hotkeyManager: HotkeyManager;
  let overlayManager: OverlayManager;

  const getProviderStatus = async (): Promise<ProviderStatusInfo> => {
    const s = settingsRepo.get();
    const secrets = await secretStore.getAvailability();

    const visionLocal = s.visionProvider === 'ollama';
    let visionReady = false;
    let visionDetail = '';
    if (s.visionProvider === 'ollama') {
      visionReady = cachedOllamaVisionModels.includes(s.ollamaModel);
      visionDetail = visionReady
        ? `Local Ollama (${s.ollamaModel})`
        : cachedOllamaModels.includes(s.ollamaModel)
        ? `Model "${s.ollamaModel}" is text-only (no vision)`
        : `Model "${s.ollamaModel}" not pulled in Ollama`;
    } else if (s.visionProvider === 'openai') {
      visionReady = secrets.openai_api_key && s.privacyMode !== 'local_only';
      visionDetail = s.privacyMode === 'local_only' ? 'Blocked by Local-Only mode' : secrets.openai_api_key ? `OpenAI (${s.openaiModel})` : 'Needs OpenAI API key';
    } else if (s.visionProvider === 'anthropic') {
      visionReady = secrets.anthropic_api_key && s.privacyMode !== 'local_only';
      visionDetail = s.privacyMode === 'local_only' ? 'Blocked by Local-Only mode' : secrets.anthropic_api_key ? `Claude (${s.anthropicModel})` : 'Needs Anthropic API key';
    } else if (s.visionProvider === 'groq') {
      visionReady = secrets.groq_api_key && s.privacyMode !== 'local_only';
      visionDetail = s.privacyMode === 'local_only' ? 'Blocked by Local-Only mode' : secrets.groq_api_key ? `Groq (${s.groqModel})` : 'Needs Groq API key';
    } else {
      visionReady = secrets.gemini_api_key && s.privacyMode !== 'local_only';
      visionDetail = s.privacyMode === 'local_only' ? 'Blocked by Local-Only mode' : secrets.gemini_api_key ? `Gemini (${s.geminiModel})` : 'Needs Gemini API key';
    }

    const sttLocal = s.sttProvider === 'local_whisper';
    const sttReady =
      s.sttProvider === 'local_whisper'
        ? true
        : s.privacyMode !== 'local_only' &&
          (s.sttProvider === 'openai_whisper' ? secrets.openai_api_key : secrets.assemblyai_api_key);
    const sttDetail =
      s.sttProvider === 'local_whisper'
        ? `Local Whisper (${s.whisperModelPath})`
        : s.privacyMode === 'local_only'
        ? 'Blocked by Local-Only mode'
        : sttReady
        ? s.sttProvider === 'openai_whisper'
          ? 'OpenAI Whisper'
          : 'AssemblyAI'
        : `Needs ${s.sttProvider === 'openai_whisper' ? 'OpenAI' : 'AssemblyAI'} API key`;

    const ttsLocal = s.ttsProvider === 'windows_sapi' || s.ttsProvider === 'none';
    const ttsReady =
      s.ttsProvider === 'windows_sapi' || s.ttsProvider === 'none'
        ? true
        : s.privacyMode !== 'local_only' &&
          (s.ttsProvider === 'openai_tts' ? secrets.openai_api_key : secrets.elevenlabs_api_key);
    const ttsDetail =
      s.ttsProvider === 'windows_sapi'
        ? `Windows Offline (${s.windowsTtsVoice})`
        : s.ttsProvider === 'none'
        ? 'Muted / Disabled'
        : s.privacyMode === 'local_only'
        ? 'Blocked by Local-Only mode'
        : ttsReady
        ? s.ttsProvider === 'elevenlabs'
          ? 'ElevenLabs'
          : 'OpenAI TTS'
        : `Needs ${s.ttsProvider === 'elevenlabs' ? 'ElevenLabs' : 'OpenAI'} API key`;

    return {
      vision: { provider: s.visionProvider, ready: visionReady, detail: visionDetail, isLocal: visionLocal },
      stt: { provider: s.sttProvider, ready: sttReady, detail: sttDetail, isLocal: sttLocal },
      tts: { provider: s.ttsProvider, ready: ttsReady, detail: ttsDetail, isLocal: ttsLocal },
      ollamaModels: cachedOllamaModels,
      ollamaVisionModels: cachedOllamaVisionModels,
    };
  };

  const agentRunner = new AllowlistedAgentRunner(
    () => settingsRepo.get(),
    secretStore,
    () => secretStore.getAvailability(),
  );

  const orchestrator = new CompanionOrchestrator({
    settingsRepo,
    sessionRepo,
    secretStore,
    logger,
    screenCapture: new WindowsScreenCapture(),
    getDisplays: () => DisplayCatalog.listDisplays(),
    getCursorDip: () => screen.getCursorScreenPoint(),
    createSttProvider: async (s, sec) => {
      if (s.sttProvider === 'openai_whisper') {
        return new OpenAiWhisperProvider((await sec.getSecret('openai_api_key')) ?? '');
      }
      if (s.sttProvider === 'assemblyai') {
        return new AssemblyAiSttProvider((await sec.getSecret('assemblyai_api_key')) ?? '');
      }
      return new LocalWhisperProvider(s.whisperCommandPath, s.whisperModelPath);
    },
    createAssistantProvider: async (s, sec, displayIds) => {
      if (s.visionProvider === 'openai') {
        return new OpenAiVisionProvider((await sec.getSecret('openai_api_key')) ?? '', s.openaiModel, displayIds);
      }
      if (s.visionProvider === 'anthropic') {
        return new AnthropicVisionProvider((await sec.getSecret('anthropic_api_key')) ?? '', s.anthropicModel, displayIds);
      }
      if (s.visionProvider === 'groq') {
        return new GroqVisionProvider((await sec.getSecret('groq_api_key')) ?? '', s.groqModel, displayIds);
      }
      if (s.visionProvider === 'gemini') {
        return new GeminiVisionProvider((await sec.getSecret('gemini_api_key')) ?? '', s.geminiModel, displayIds);
      }
      return new OllamaVisionProvider(s.ollamaBaseUrl, s.ollamaModel, displayIds);
    },
    createTtsProvider: async (s, sec) => {
      if (s.ttsProvider === 'none') return new NoOpTtsProvider();
      if (s.ttsProvider === 'elevenlabs') {
        return new ElevenLabsTtsProvider((await sec.getSecret('elevenlabs_api_key')) ?? '', s.elevenLabsVoiceId);
      }
      if (s.ttsProvider === 'openai_tts') {
        return new OpenAiTtsProvider((await sec.getSecret('openai_api_key')) ?? '');
      }
      return new WindowsSapiTtsProvider(s.windowsTtsVoice, s.windowsTtsRate);
    },
    agentRunner,
    getProviderStatus,
    onAudioCommand: (action, sessionId) => {
      const worker = createAudioWorkerWindow();
      const send = () => worker.webContents.send('audio:command', { action, sessionId });
      if (worker.webContents.isLoading()) {
        worker.webContents.once('did-finish-load', send);
      } else {
        send();
      }
    },
    onPlayTtsAudio: (audioBase64, mimeType) => {
      const worker = createAudioWorkerWindow();
      return new Promise<void>((resolve) => {
        ttsDoneResolver = resolve;
        const send = () => worker.webContents.send('tts:play', { audioBase64, mimeType });
        if (worker.webContents.isLoading()) {
          worker.webContents.once('did-finish-load', send);
        } else {
          send();
        }
        setTimeout(() => {
          if (ttsDoneResolver === resolve) {
            ttsDoneResolver = null;
            resolve();
          }
        }, 30000);
      });
    },
    onStopTtsAudio: () => {
      if (audioWorkerWindow && !audioWorkerWindow.isDestroyed()) {
        audioWorkerWindow.webContents.send('tts:stop');
      }
      if (ttsDoneResolver) {
        ttsDoneResolver();
        ttsDoneResolver = null;
      }
    },
    onSnapshotChanged: (snap) => {
      if (controlWindow && !controlWindow.isDestroyed()) {
        controlWindow.webContents.send('app:snapshot', snap);
      }
      trayController?.update(snap.settings, snap.state);
    },
    onOverlayChanged: (payload) => {
      overlayManager?.sendState(payload, settingsRepo.get().selectedDisplayId);
    },
    onActiveStateChanged: (isActive) => {
      hotkeyManager?.setCancelShortcutActive(isActive, settingsRepo.get().cancelHotkey);
    },
  });

  overlayManager = new OverlayManager(preloadPath, devUrl, distHtmlPath, () => {
    orchestrator.pushCursorPosition();
  });

  hotkeyManager = new HotkeyManager({
    onPushToTalkDown: () => {
      void orchestrator.startPushToTalk();
    },
    onPushToTalkUp: () => {
      orchestrator.stopPushToTalk();
    },
    onCancel: () => {
      void orchestrator.cancelActive('escape_hotkey');
    },
    onCollisionWarning: (msg) => {
      logger.warn('Hotkey', msg);
      void orchestrator.emitSnapshot();
    },
  });

  trayController = new TrayIconController({
    onOpenControlCenter: () => {
      const win = createControlWindow();
      win.show();
      win.focus();
    },
    onTogglePause: () => {
      const next = !settingsRepo.get().paused;
      settingsRepo.update({ paused: next });
      if (next) void orchestrator.cancelActive('paused_from_tray');
      void orchestrator.emitSnapshot();
    },
    onToggleMute: () => {
      const next = !settingsRepo.get().muted;
      settingsRepo.update({ muted: next });
      void orchestrator.emitSnapshot();
    },
    onCancelActive: () => {
      void orchestrator.cancelActive('tray_cancel');
    },
    onTriggerQuickAsk: () => {
      const win = createControlWindow();
      win.show();
      win.focus();
    },
    onQuit: () => {
      isQuitting = true;
      void orchestrator.cancelActive('app_quit').finally(() => app.quit());
    },
  });

  trayController.init(initialSettings, 'IDLE');
  hotkeyManager.register(initialSettings.hotkey);
  applyStartupSetting(initialSettings.launchAtStartup);
  createAudioWorkerWindow();
  overlayManager.ensureCreated();

  if (!process.argv.includes('--launch-hidden')) {
    createControlWindow();
  }

  // Lifecycle edge cases
  app.on('second-instance', () => {
    const win = createControlWindow();
    win.show();
    win.focus();
  });

  powerMonitor.on('lock-screen', () => {
    void orchestrator.cancelActive('windows_lock');
  });
  powerMonitor.on('suspend', () => {
    void orchestrator.cancelActive('windows_suspend');
  });

  const handleDisplayChange = () => {
    logger.info('Display', 'Display topology updated');
    overlayManager.positionOnDisplay(settingsRepo.get().selectedDisplayId);
    void orchestrator.emitSnapshot();
  };
  screen.on('display-added', handleDisplayChange);
  screen.on('display-removed', handleDisplayChange);
  screen.on('display-metrics-changed', handleDisplayChange);

  app.on('before-quit', () => {
    isQuitting = true;
    hotkeyManager.unregister();
    overlayManager.destroy();
    trayController.destroy();
  });

  // IPC Handlers
  ipcMain.handle('app:get-snapshot', () => orchestrator.getSnapshot());

  ipcMain.handle('app:update-settings', async (_e, patch: Partial<AppSettings>) => {
    const prev = settingsRepo.get();
    const next = settingsRepo.update(patch);
    if (patch.hotkey && patch.hotkey !== prev.hotkey) {
      hotkeyManager.register(next.hotkey);
    }
    if (patch.launchAtStartup !== undefined && patch.launchAtStartup !== prev.launchAtStartup) {
      applyStartupSetting(next.launchAtStartup);
    }
    if (patch.saveHistoryOptIn === false && prev.saveHistoryOptIn) {
      sessionRepo.clearAll();
    }
    if (patch.ollamaBaseUrl && patch.ollamaBaseUrl !== prev.ollamaBaseUrl) {
      await refreshOllamaCache();
    }
    trayController.update(next, orchestrator.getState());
    return orchestrator.getSnapshot();
  });

  ipcMain.handle('app:set-secret', async (_e, key: SecretKeyName, value: string) => {
    await secretStore.setSecret(key, value);
    logger.info('Secrets', 'Updated encrypted secret in Windows DPAPI store', { key });
    return orchestrator.getSnapshot();
  });

  ipcMain.handle('app:delete-secret', async (_e, key: SecretKeyName) => {
    await secretStore.deleteSecret(key);
    logger.info('Secrets', 'Removed secret from Windows DPAPI store', { key });
    return orchestrator.getSnapshot();
  });

  ipcMain.handle('app:submit-prompt', async (_e, text: string, includeScreen: boolean) => {
    void orchestrator.submitTextPrompt(text, includeScreen);
  });

  ipcMain.handle('app:ptt-start', async () => {
    await orchestrator.startPushToTalk();
  });

  ipcMain.handle('app:ptt-stop', async () => {
    orchestrator.stopPushToTalk();
  });

  ipcMain.handle('app:cancel', async () => {
    await orchestrator.cancelActive('ui_cancel');
  });

  ipcMain.handle('app:cloud-confirm', async (_e, approved: boolean, remember: boolean) => {
    orchestrator.resolveCloudConfirmation(approved, remember);
  });

  ipcMain.handle('app:approve-agent', async (_e, proposalId?: string) => {
    void orchestrator.approveAndRunAgent(proposalId);
  });

  ipcMain.handle('app:dismiss-agent', async () => {
    orchestrator.dismissAgentProposal();
  });

  ipcMain.handle('app:test-overlay', async (_e, bundle: SpatialAnnotationBundle, label: string) => {
    orchestrator.showSyntheticOverlayTest(bundle, label);
  });

  ipcMain.handle('app:clear-overlay', async () => {
    orchestrator.clearOverlayGraphics();
  });

  ipcMain.handle('app:clear-history', async () => {
    sessionRepo.clearAll();
    return orchestrator.getSnapshot();
  });

  ipcMain.handle('app:clear-logs', async () => {
    logger.clear();
    return orchestrator.getSnapshot();
  });

  ipcMain.handle('app:refresh-providers', async () => {
    await refreshOllamaCache();
    return orchestrator.getSnapshot();
  });

  ipcMain.handle('app:open-folder', async (_e, folderPath: string) => {
    await shell.openPath(folderPath);
  });

  ipcMain.on(
    'audio:captured',
    (
      _e,
      payload: { sessionId: string; wavBytes: number[]; mimeType: 'audio/wav' | 'audio/webm'; durationMs: number },
    ) => {
      void orchestrator.handleCapturedAudio(payload.sessionId, {
        wavBytes: new Uint8Array(payload.wavBytes),
        mimeType: payload.mimeType,
        durationMs: payload.durationMs,
      });
    },
  );

  ipcMain.on(
    'audio:capture-error',
    (_e, payload: { sessionId: string; message: string }) => {
      if (
        !payload ||
        typeof payload.sessionId !== 'string' ||
        typeof payload.message !== 'string' ||
        !payload.message.trim()
      ) {
        logger.warn('Audio', 'Ignored invalid microphone capture error payload');
        return;
      }
      void orchestrator.handleAudioCaptureError(payload.sessionId, payload.message.trim().slice(0, 300));
    },
  );

  ipcMain.on('audio:level', (_e, level: number) => {
    orchestrator.updateAudioLevel(level);
  });

  ipcMain.on('tts:done', () => {
    if (ttsDoneResolver) {
      ttsDoneResolver();
      ttsDoneResolver = null;
    }
  });

  logger.info('App', 'Clicky Companion started idle in tray', { isDev });
});
