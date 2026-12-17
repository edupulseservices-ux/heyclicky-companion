import { contextBridge, ipcRenderer } from 'electron';
import {
  AppSettings,
  AppSnapshot,
  OverlayStatePayload,
  SecretKeyName,
  SpatialAnnotationBundle,
} from '../shared/types';

export interface ClickyBridgeApi {
  getSnapshot: () => Promise<AppSnapshot>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSnapshot>;
  setSecret: (key: SecretKeyName, value: string) => Promise<AppSnapshot>;
  deleteSecret: (key: SecretKeyName) => Promise<AppSnapshot>;
  submitPrompt: (text: string, includeScreen: boolean) => Promise<void>;
  startPushToTalk: () => Promise<void>;
  stopPushToTalk: () => Promise<void>;
  cancelActive: () => Promise<void>;
  resolveCloudConfirmation: (approved: boolean, rememberAlwaysAllow?: boolean) => Promise<void>;
  approveAgent: (proposalId?: string) => Promise<void>;
  dismissAgent: () => Promise<void>;
  testOverlay: (bundle: SpatialAnnotationBundle, label: string) => Promise<void>;
  clearOverlay: () => Promise<void>;
  clearHistory: () => Promise<AppSnapshot>;
  clearLogs: () => Promise<AppSnapshot>;
  refreshProviders: () => Promise<AppSnapshot>;
  openWorkspaceFolder: (folderPath: string) => Promise<void>;
  onSnapshot: (cb: (snap: AppSnapshot) => void) => () => void;
  onOverlayState: (cb: (payload: OverlayStatePayload & { displayBounds?: { x: number; y: number; width: number; height: number } }) => void) => () => void;
  onAudioCommand: (cb: (cmd: { action: 'start' | 'stop' | 'cancel'; sessionId: string }) => void) => () => void;
  onPlayTtsAudio: (cb: (payload: { audioBase64: string; mimeType: string }) => void) => () => void;
  onStopTtsAudio: (cb: () => void) => () => void;
  sendCapturedAudio: (sessionId: string, wavBytes: Uint8Array, mimeType: 'audio/wav' | 'audio/webm', durationMs: number) => void;
  sendAudioCaptureError: (sessionId: string, message: string) => void;
  sendAudioLevel: (level: number) => void;
  notifyTtsPlaybackDone: () => void;
}

const api: ClickyBridgeApi = {
  getSnapshot: () => ipcRenderer.invoke('app:get-snapshot'),
  updateSettings: (patch) => ipcRenderer.invoke('app:update-settings', patch),
  setSecret: (key, value) => ipcRenderer.invoke('app:set-secret', key, value),
  deleteSecret: (key) => ipcRenderer.invoke('app:delete-secret', key),
  submitPrompt: (text, includeScreen) => ipcRenderer.invoke('app:submit-prompt', text, includeScreen),
  startPushToTalk: () => ipcRenderer.invoke('app:ptt-start'),
  stopPushToTalk: () => ipcRenderer.invoke('app:ptt-stop'),
  cancelActive: () => ipcRenderer.invoke('app:cancel'),
  resolveCloudConfirmation: (approved, rememberAlwaysAllow) =>
    ipcRenderer.invoke('app:cloud-confirm', approved, Boolean(rememberAlwaysAllow)),
  approveAgent: (proposalId) => ipcRenderer.invoke('app:approve-agent', proposalId),
  dismissAgent: () => ipcRenderer.invoke('app:dismiss-agent'),
  testOverlay: (bundle, label) => ipcRenderer.invoke('app:test-overlay', bundle, label),
  clearOverlay: () => ipcRenderer.invoke('app:clear-overlay'),
  clearHistory: () => ipcRenderer.invoke('app:clear-history'),
  clearLogs: () => ipcRenderer.invoke('app:clear-logs'),
  refreshProviders: () => ipcRenderer.invoke('app:refresh-providers'),
  openWorkspaceFolder: (folderPath) => ipcRenderer.invoke('app:open-folder', folderPath),
  onSnapshot: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, snap: AppSnapshot) => cb(snap);
    ipcRenderer.on('app:snapshot', handler);
    return () => ipcRenderer.removeListener('app:snapshot', handler);
  },
  onOverlayState: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: OverlayStatePayload) => cb(payload);
    ipcRenderer.on('overlay:state', handler);
    return () => ipcRenderer.removeListener('overlay:state', handler);
  },
  onAudioCommand: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, cmd: { action: 'start' | 'stop' | 'cancel'; sessionId: string }) => cb(cmd);
    ipcRenderer.on('audio:command', handler);
    return () => ipcRenderer.removeListener('audio:command', handler);
  },
  onPlayTtsAudio: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: { audioBase64: string; mimeType: string }) => cb(payload);
    ipcRenderer.on('tts:play', handler);
    return () => ipcRenderer.removeListener('tts:play', handler);
  },
  onStopTtsAudio: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('tts:stop', handler);
    return () => ipcRenderer.removeListener('tts:stop', handler);
  },
  sendCapturedAudio: (sessionId, wavBytes, mimeType, durationMs) => {
    ipcRenderer.send('audio:captured', { sessionId, wavBytes: Array.from(wavBytes), mimeType, durationMs });
  },
  sendAudioCaptureError: (sessionId, message) => {
    ipcRenderer.send('audio:capture-error', { sessionId, message });
  },
  sendAudioLevel: (level) => {
    ipcRenderer.send('audio:level', level);
  },
  notifyTtsPlaybackDone: () => {
    ipcRenderer.send('tts:done');
  },
};

contextBridge.exposeInMainWorld('clickyApi', api);
