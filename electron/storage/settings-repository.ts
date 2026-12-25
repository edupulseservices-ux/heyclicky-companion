import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { AppSettings } from '../../shared/types';

export const SETTINGS_SCHEMA_VERSION = 2;

export function createDefaultSettings(agentWorkspaceDir?: string): AppSettings {
  return {
    launchAtStartup: false,
    paused: false,
    muted: false,
    hotkey: 'Control+Shift+Space',
    cancelHotkey: 'Escape',
    selectedDisplayId: 'active',
    responseMode: 'both',
    privacyMode: 'cloud_with_confirmation',
    blockedAppPatterns: [
      '1password',
      'bitwarden',
      'keepass',
      'lastpass',
      'dashlane',
      'incognito',
      'inprivate',
      'windows security',
      'credential manager',
    ],
    saveHistoryOptIn: false,
    overlayAutoClearMs: 18000,
    cursorBuddyEnabled: true,
    accentColor: 'orange',
    visionProvider: 'groq',
    ollamaBaseUrl: 'http://127.0.0.1:11434',
    ollamaModel: 'moondream',
    openaiModel: 'gpt-4o-mini',
    anthropicModel: 'claude-sonnet-4-20250514',
    geminiModel: 'gemini-2.5-flash',
    groqModel: 'qwen/qwen3.8-27b',
    sttProvider: 'local_whisper',
    whisperCommandPath: 'whisper',
    whisperModelPath: 'base.en',
    ttsProvider: 'windows_sapi',
    windowsTtsVoice: 'Microsoft Zira Desktop',
    windowsTtsRate: 1,
    elevenLabsVoiceId: '21m00Tcm4TlvDq8ikWAM',
    agentWorkspaceDir: agentWorkspaceDir ?? path.join(os.homedir(), 'Documents', 'DoomWorkspace'),
  };
}

interface StoredSettingsEnvelope {
  schemaVersion: number;
  settings: Partial<AppSettings>;
}

export class SettingsRepository {
  private readonly filePath: string;
  private cached: AppSettings;

  constructor(userDataDir: string, defaultAgentWorkspaceDir?: string) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.filePath = path.join(userDataDir, 'settings.json');
    this.cached = this.loadFromDisk(defaultAgentWorkspaceDir);
  }

  private loadFromDisk(defaultAgentWorkspaceDir?: string): AppSettings {
    const defaults = createDefaultSettings(defaultAgentWorkspaceDir);
    if (!fs.existsSync(this.filePath)) {
      this.writeEnvelope(defaults);
      return defaults;
    }

    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as StoredSettingsEnvelope | Partial<AppSettings>;
      const rawSettings =
        parsed && typeof parsed === 'object' && 'settings' in parsed && parsed.settings
          ? parsed.settings
          : (parsed as Partial<AppSettings>);
      const schemaVersion =
        parsed && typeof parsed === 'object' && 'schemaVersion' in parsed && typeof parsed.schemaVersion === 'number'
          ? parsed.schemaVersion
          : 0;
      const settingsToMigrate =
        schemaVersion < SETTINGS_SCHEMA_VERSION && rawSettings.visionProvider === 'openai'
          ? { ...rawSettings, visionProvider: 'groq' as const }
          : rawSettings;

      const merged = this.migrateAndValidate(settingsToMigrate, defaults);
      this.writeEnvelope(merged);
      return merged;
    } catch {
      this.writeEnvelope(defaults);
      return defaults;
    }
  }

  migrateAndValidate(raw: Partial<AppSettings>, defaults: AppSettings): AppSettings {
    const merged: AppSettings = { ...defaults };

    if (typeof raw.launchAtStartup === 'boolean') merged.launchAtStartup = raw.launchAtStartup;
    if (typeof raw.paused === 'boolean') merged.paused = raw.paused;
    if (typeof raw.muted === 'boolean') merged.muted = raw.muted;
    if (typeof raw.hotkey === 'string' && raw.hotkey.trim()) merged.hotkey = raw.hotkey.trim();
    if (typeof raw.cancelHotkey === 'string' && raw.cancelHotkey.trim()) merged.cancelHotkey = raw.cancelHotkey.trim();
    if (typeof raw.selectedDisplayId === 'string' && raw.selectedDisplayId.trim()) {
      merged.selectedDisplayId = raw.selectedDisplayId.trim();
    }
    if (raw.responseMode === 'text' || raw.responseMode === 'voice' || raw.responseMode === 'both') {
      merged.responseMode = raw.responseMode;
    }
    if (
      raw.privacyMode === 'local_only' ||
      raw.privacyMode === 'cloud_with_confirmation' ||
      raw.privacyMode === 'cloud_allowed'
    ) {
      merged.privacyMode = raw.privacyMode;
    }
    if (Array.isArray(raw.blockedAppPatterns)) {
      merged.blockedAppPatterns = raw.blockedAppPatterns
        .filter((x): x is string => typeof x === 'string')
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean);
    }
    if (typeof raw.saveHistoryOptIn === 'boolean') merged.saveHistoryOptIn = raw.saveHistoryOptIn;
    if (typeof raw.overlayAutoClearMs === 'number' && Number.isFinite(raw.overlayAutoClearMs)) {
      merged.overlayAutoClearMs = Math.min(120000, Math.max(3000, Math.round(raw.overlayAutoClearMs)));
    }
    if (typeof raw.cursorBuddyEnabled === 'boolean') merged.cursorBuddyEnabled = raw.cursorBuddyEnabled;
    if (
      raw.accentColor === 'orange' ||
      raw.accentColor === 'red' ||
      raw.accentColor === 'green' ||
      raw.accentColor === 'blue' ||
      raw.accentColor === 'yellow'
    ) {
      merged.accentColor = raw.accentColor;
    }
    if (
      raw.visionProvider === 'ollama' ||
      raw.visionProvider === 'openai' ||
      raw.visionProvider === 'anthropic' ||
      raw.visionProvider === 'gemini' ||
      raw.visionProvider === 'groq'
    ) {
      merged.visionProvider = raw.visionProvider;
    }
    if (typeof raw.ollamaBaseUrl === 'string' && raw.ollamaBaseUrl.trim()) {
      merged.ollamaBaseUrl = raw.ollamaBaseUrl.trim().replace(/\/+$/, '');
    }
    if (typeof raw.ollamaModel === 'string' && raw.ollamaModel.trim()) merged.ollamaModel = raw.ollamaModel.trim();
    if (typeof raw.openaiModel === 'string' && raw.openaiModel.trim()) merged.openaiModel = raw.openaiModel.trim();
    if (typeof raw.anthropicModel === 'string' && raw.anthropicModel.trim()) merged.anthropicModel = raw.anthropicModel.trim();
    if (typeof raw.geminiModel === 'string' && raw.geminiModel.trim()) merged.geminiModel = raw.geminiModel.trim();
    if (typeof raw.groqModel === 'string' && raw.groqModel.trim()) merged.groqModel = raw.groqModel.trim();

    if (
      raw.sttProvider === 'local_whisper' ||
      raw.sttProvider === 'openai_whisper' ||
      raw.sttProvider === 'assemblyai'
    ) {
      merged.sttProvider = raw.sttProvider;
    }
    if (typeof raw.whisperCommandPath === 'string' && raw.whisperCommandPath.trim()) {
      merged.whisperCommandPath = raw.whisperCommandPath.trim();
    }
    if (typeof raw.whisperModelPath === 'string' && raw.whisperModelPath.trim()) {
      merged.whisperModelPath = raw.whisperModelPath.trim();
    }
    if (
      raw.ttsProvider === 'windows_sapi' ||
      raw.ttsProvider === 'openai_tts' ||
      raw.ttsProvider === 'elevenlabs' ||
      raw.ttsProvider === 'none'
    ) {
      merged.ttsProvider = raw.ttsProvider;
    }
    if (typeof raw.windowsTtsVoice === 'string' && raw.windowsTtsVoice.trim()) {
      merged.windowsTtsVoice = raw.windowsTtsVoice.trim();
    }
    if (typeof raw.windowsTtsRate === 'number' && Number.isFinite(raw.windowsTtsRate)) {
      merged.windowsTtsRate = Math.min(10, Math.max(-10, Math.round(raw.windowsTtsRate)));
    }
    if (typeof raw.elevenLabsVoiceId === 'string' && raw.elevenLabsVoiceId.trim()) {
      merged.elevenLabsVoiceId = raw.elevenLabsVoiceId.trim();
    }
    if (typeof raw.agentWorkspaceDir === 'string' && raw.agentWorkspaceDir.trim()) {
      merged.agentWorkspaceDir = raw.agentWorkspaceDir.trim();
    }

    return merged;
  }

  private writeEnvelope(settings: AppSettings): void {
    // Strip any accidental secret fields before persisting settings.json
    const safeCopy = { ...settings } as Record<string, unknown>;
    delete safeCopy.apiKey;
    delete safeCopy.openaiApiKey;
    delete safeCopy.anthropicApiKey;
    delete safeCopy.geminiApiKey;
    delete safeCopy.groqApiKey;

    const envelope: StoredSettingsEnvelope = {
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      settings: safeCopy as Partial<AppSettings>,
    };
    fs.writeFileSync(this.filePath, JSON.stringify(envelope, null, 2), 'utf8');
  }

  get(): AppSettings {
    return { ...this.cached, blockedAppPatterns: [...this.cached.blockedAppPatterns] };
  }

  update(patch: Partial<AppSettings>): AppSettings {
    const next = this.migrateAndValidate({ ...this.cached, ...patch }, createDefaultSettings(this.cached.agentWorkspaceDir));
    this.cached = next;
    this.writeEnvelope(next);
    return this.get();
  }
}
