import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CompanionOrchestrator } from '../electron/core/companion-orchestrator';
import { RedactedLogger } from '../electron/diagnostics/redacted-logger';
import { IAgentRunner, IAssistantProvider, ITranscriptionProvider, ITtsProvider } from '../electron/providers/interfaces';
import { InMemorySecretStore } from '../electron/storage/secret-store';
import { SessionRepository } from '../electron/storage/session-repository';
import { SettingsRepository } from '../electron/storage/settings-repository';
import { DisplayDescriptor, SessionState } from '../shared/types';

const TEST_DISPLAY: DisplayDescriptor = {
  displayId: 'DISPLAY-1',
  numericId: 1,
  label: 'Primary',
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
  pixelSize: { width: 1920, height: 1080 },
  scaleFactor: 1,
  isPrimary: true,
};

function makeHarness(options?: {
  localVision?: boolean;
  throwInVision?: boolean;
  privacyMode?: 'local_only' | 'cloud_with_confirmation' | 'cloud_allowed';
}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clicky-orch-'));
  const settingsRepo = new SettingsRepository(dir);
  if (options?.privacyMode) {
    settingsRepo.update({ privacyMode: options.privacyMode });
  }
  const sessionRepo = new SessionRepository(dir);
  const secretStore = new InMemorySecretStore();
  const logger = new RedactedLogger();
  const states: SessionState[] = [];
  const audioCommands: Array<{ action: 'start' | 'stop' | 'cancel'; sessionId: string }> = [];

  const mockStt: ITranscriptionProvider = {
    id: 'mock_stt',
    isLocal: true,
    transcribe: async () => 'where is settings?',
  };

  const mockAssistant: IAssistantProvider = {
    id: 'mock_vision',
    isLocal: options?.localVision ?? true,
    async *streamResponse() {
      if (options?.throwInVision) {
        throw new Error('Injected vision provider failure');
      }
      yield {
        type: 'complete',
        structured: {
          answer: 'Settings is in the upper right.',
          mode: 'companion',
          annotations: {
            points: [{ displayId: 'DISPLAY-1', xNorm: 0.9, yNorm: 0.1, label: 'Settings' }],
            arrows: [],
            boxes: [],
            drawings: [],
            stickyNotes: [],
            diagrams: [],
            vectorDiagrams: [],
          },
        },
      };
    },
  };

  const mockTts: ITtsProvider = {
    id: 'mock_tts',
    isLocal: true,
    speak: async () => ({ handledNatively: true }),
  };

  const mockAgent: IAgentRunner = {
    execute: async (prop) => ({
      id: prop.id,
      title: prop.title,
      status: 'completed',
      detail: 'Done',
      progress: 1,
    }),
  };

  const orchestrator = new CompanionOrchestrator({
    settingsRepo,
    sessionRepo,
    secretStore,
    logger,
    screenCapture: {
      captureOnce: async () => ({
        display: TEST_DISPLAY,
        screenshot: {
          displayId: 'DISPLAY-1',
          widthPx: 1920,
          heightPx: 1080,
          capturedAt: new Date().toISOString(),
          mimeType: 'image/jpeg',
          base64Data: 'AAAA',
          redacted: false,
        },
      }),
    },
    getDisplays: () => [TEST_DISPLAY],
    getCursorDip: () => ({ x: 500, y: 400 }),
    createSttProvider: async () => mockStt,
    createAssistantProvider: async () => mockAssistant,
    createTtsProvider: async () => mockTts,
    agentRunner: mockAgent,
    getProviderStatus: async () => ({
      vision: { provider: 'ollama', ready: true, detail: 'ok', isLocal: true },
      stt: { provider: 'local_whisper', ready: true, detail: 'ok', isLocal: true },
      tts: { provider: 'windows_sapi', ready: true, detail: 'ok', isLocal: true },
      ollamaModels: [],
      ollamaVisionModels: [],
    }),
    onAudioCommand: (action, sessionId) => audioCommands.push({ action, sessionId }),
    onPlayTtsAudio: async () => {},
    onStopTtsAudio: () => {},
    onSnapshotChanged: (snap) => states.push(snap.state),
    onOverlayChanged: () => {},
    onActiveStateChanged: () => {},
  });

  return {
    dir,
    orchestrator,
    states,
    audioCommands,
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

describe('CompanionOrchestrator State Machine', () => {
  it('starts in IDLE and returns cleanly to IDLE after a complete text+vision session', async () => {
    const h = makeHarness({ localVision: true });
    try {
      expect(h.orchestrator.getState()).toBe('IDLE');
      await h.orchestrator.submitTextPrompt('where is settings?', true);
      expect(h.orchestrator.getState()).toBe('IDLE');
      const snap = await h.orchestrator.getSnapshot();
      expect(snap.lastResponse?.annotations.points).toHaveLength(1);
    } finally {
      h.cleanup();
    }
  });

  it('recovers to IDLE with readable error on injected provider failure', async () => {
    const h = makeHarness({ localVision: true, throwInVision: true });
    try {
      await h.orchestrator.submitTextPrompt('test error', true);
      expect(h.orchestrator.getState()).toBe('IDLE');
      const snap = await h.orchestrator.getSnapshot();
      expect(snap.lastError).toContain('Injected vision provider failure');
    } finally {
      h.cleanup();
    }
  });

  it('blocks cloud provider when privacyMode is local_only', async () => {
    const h = makeHarness({ localVision: false, privacyMode: 'local_only' });
    try {
      await h.orchestrator.submitTextPrompt('test local only', true);
      expect(h.orchestrator.getState()).toBe('IDLE');
      const snap = await h.orchestrator.getSnapshot();
      expect(snap.lastError).toContain('Local Only');
    } finally {
      h.cleanup();
    }
  });

  it('cancels listening state cleanly back to IDLE', async () => {
    const h = makeHarness({ localVision: true });
    try {
      await h.orchestrator.startPushToTalk();
      expect(h.orchestrator.getState()).toBe('LISTENING');
      await h.orchestrator.cancelActive('test_cancel');
      expect(h.orchestrator.getState()).toBe('IDLE');
    } finally {
      h.cleanup();
    }
  });

  it('surfaces microphone capture failures and returns from LISTENING to IDLE', async () => {
    const h = makeHarness({ localVision: true });
    try {
      await h.orchestrator.startPushToTalk();
      const startCommand = h.audioCommands[h.audioCommands.length - 1];
      await h.orchestrator.handleAudioCaptureError(
        startCommand.sessionId,
        'Microphone access was denied. Allow microphone access and try again.',
      );

      expect(h.orchestrator.getState()).toBe('IDLE');
      const snap = await h.orchestrator.getSnapshot();
      expect(snap.lastError).toContain('Microphone access was denied');
    } finally {
      h.cleanup();
    }
  });

  it('clears the previous answer when a new push-to-talk session starts', async () => {
    const h = makeHarness({ localVision: true });
    try {
      await h.orchestrator.submitTextPrompt('first question', false);
      expect((await h.orchestrator.getSnapshot()).lastResponse).not.toBeNull();

      await h.orchestrator.startPushToTalk();

      const snap = await h.orchestrator.getSnapshot();
      expect(snap.lastResponse).toBeNull();
      expect(snap.lastTranscript).toBe('');
      await h.orchestrator.cancelActive('test_cancel');
    } finally {
      h.cleanup();
    }
  });
});
