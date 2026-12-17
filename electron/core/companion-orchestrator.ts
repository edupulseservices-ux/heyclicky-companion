import crypto from 'node:crypto';
import {
  AgentTaskProposal,
  AgentTaskStatus,
  AppSettings,
  AppSnapshot,
  AssistantStructuredResponse,
  CloudConfirmationRequest,
  ConversationTurn,
  DisplayDescriptor,
  OverlayStatePayload,
  ProviderStatusInfo,
  ScreenshotContext,
  SecretAvailability,
  SessionContext,
  SessionState,
  SpatialAnnotationBundle,
} from '../../shared/types';
import { RedactedLogger } from '../diagnostics/redacted-logger';
import {
  AudioBufferInput,
  IAgentRunner,
  IAssistantProvider,
  ITranscriptionProvider,
  ITtsProvider,
  TtsSpeechResult,
} from '../providers/interfaces';
import { CoordinateMapper } from '../screen/coordinate-mapper';
import { IScreenCapture } from '../screen/screen-capture';
import { ISecretStore } from '../storage/secret-store';
import { SessionRepository } from '../storage/session-repository';
import { SettingsRepository } from '../storage/settings-repository';
import { CancellationCoordinator } from './cancellation-coordinator';

export interface OrchestratorPorts {
  settingsRepo: SettingsRepository;
  sessionRepo: SessionRepository;
  secretStore: ISecretStore;
  logger: RedactedLogger;
  screenCapture: IScreenCapture;
  getDisplays: () => DisplayDescriptor[];
  getCursorDip: () => { x: number; y: number };
  createSttProvider: (settings: AppSettings, secrets: ISecretStore) => Promise<ITranscriptionProvider>;
  createAssistantProvider: (
    settings: AppSettings,
    secrets: ISecretStore,
    displayIds: string[],
  ) => Promise<IAssistantProvider>;
  createTtsProvider: (settings: AppSettings, secrets: ISecretStore) => Promise<ITtsProvider>;
  agentRunner: IAgentRunner;
  getProviderStatus: () => Promise<ProviderStatusInfo>;
  onAudioCommand: (cmd: 'start' | 'stop' | 'cancel', sessionId: string) => void;
  onPlayTtsAudio: (audioBase64: string, mimeType: string) => Promise<void>;
  onStopTtsAudio: () => void;
  onSnapshotChanged: (snapshot: AppSnapshot) => void;
  onOverlayChanged: (payload: OverlayStatePayload) => void;
  onActiveStateChanged: (isActive: boolean) => void;
}

function emptyAnnotations(): SpatialAnnotationBundle {
  return {
    points: [],
    arrows: [],
    boxes: [],
    drawings: [],
    stickyNotes: [],
    diagrams: [],
    vectorDiagrams: [],
  };
}

export class CompanionOrchestrator {
  private state: SessionState = 'IDLE';
  private readonly cancellation = new CancellationCoordinator();
  private recentTurns: ConversationTurn[] = [];
  private lastResponse: AssistantStructuredResponse | null = null;
  private lastTranscript = '';
  private lastError: string | null = null;
  private activeAnnotations: SpatialAnnotationBundle = emptyAnnotations();
  private activeAgentProposal: AgentTaskProposal | null = null;
  private activeAgentStatus: AgentTaskStatus | null = null;
  private pendingCloudConfirmation: CloudConfirmationRequest | null = null;
  private cloudConfirmResolver: ((approved: boolean) => void) | null = null;
  private audioLevel = 0;
  private statusText = 'Ready';
  private overlayClearTimer: NodeJS.Timeout | null = null;
  private activeSessionId: string | null = null;

  constructor(private readonly ports: OrchestratorPorts) {}

  getState(): SessionState {
    return this.state;
  }

  private transition(next: SessionState, statusText?: string): void {
    this.state = next;
    if (statusText !== undefined) {
      this.statusText = statusText;
    }
    this.ports.onActiveStateChanged(next !== 'IDLE');
    this.emitOverlay();
    void this.emitSnapshot();
  }

  private clearOverlayTimer(): void {
    if (this.overlayClearTimer) {
      clearTimeout(this.overlayClearTimer);
      this.overlayClearTimer = null;
    }
  }

  private scheduleOverlayAutoClear(): void {
    this.clearOverlayTimer();
    const ms = this.ports.settingsRepo.get().overlayAutoClearMs;
    this.overlayClearTimer = setTimeout(() => {
      if (this.state === 'IDLE') {
        this.activeAnnotations = emptyAnnotations();
        this.lastResponse = null;
        this.emitOverlay();
      }
    }, ms);
  }

  updateAudioLevel(level: number): void {
    this.audioLevel = Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0));
    if (this.state === 'LISTENING' || this.state === 'SPEAKING') {
      this.emitOverlay();
    }
  }

  pushCursorPosition(): void {
    if (this.state !== 'IDLE' || this.hasActiveOverlayGraphics()) {
      this.emitOverlay();
    }
  }

  hasActiveOverlayGraphics(): boolean {
    const a = this.activeAnnotations;
    return (
      a.points.length > 0 ||
      a.arrows.length > 0 ||
      a.boxes.length > 0 ||
      a.drawings.length > 0 ||
      a.stickyNotes.length > 0 ||
      a.diagrams.length > 0 ||
      a.vectorDiagrams.length > 0 ||
      this.activeAgentStatus !== null ||
      this.lastError !== null
    );
  }

  getOverlayPayload(): OverlayStatePayload {
    const settings = this.ports.settingsRepo.get();
    return {
      sessionState: this.state,
      sessionId: this.activeSessionId,
      cursorDip: this.ports.getCursorDip(),
      audioLevel: this.audioLevel,
      accentColor: settings.accentColor,
      cursorBuddyEnabled: settings.cursorBuddyEnabled,
      statusText: this.statusText,
      transcriptPreview: this.lastTranscript,
      answerText: this.lastResponse?.answer ?? '',
      annotations: this.activeAnnotations,
      agentTask: this.activeAgentStatus,
      errorMessage: this.lastError,
      paused: settings.paused,
      muted: settings.muted,
    };
  }

  async getSnapshot(): Promise<AppSnapshot> {
    const settings = this.ports.settingsRepo.get();
    const secrets: SecretAvailability = await this.ports.secretStore.getAvailability();
    const providerStatus = await this.ports.getProviderStatus();
    return {
      state: this.state,
      settings,
      secrets,
      providerStatus,
      displays: this.ports.getDisplays(),
      lastResponse: this.lastResponse,
      lastTranscript: this.lastTranscript,
      lastError: this.lastError,
      activeAgentProposal: this.activeAgentProposal,
      activeAgentStatus: this.activeAgentStatus,
      pendingCloudConfirmation: this.pendingCloudConfirmation,
      history: this.ports.sessionRepo.getAll(),
      logs: this.ports.logger.getEntries(),
      isElectron: true,
    };
  }

  private emitOverlay(): void {
    this.ports.onOverlayChanged(this.getOverlayPayload());
  }

  async emitSnapshot(): Promise<void> {
    const snap = await this.getSnapshot();
    this.ports.onSnapshotChanged(snap);
  }

  async startPushToTalk(): Promise<void> {
    const settings = this.ports.settingsRepo.get();
    if (settings.paused) {
      this.ports.logger.info('Orchestrator', 'Push-to-talk ignored while paused');
      return;
    }

    // New session cancels any prior active session
    if (this.state !== 'IDLE') {
      await this.cancelActive('superseded_by_new_session');
    }

    this.clearOverlayTimer();
    this.lastError = null;
    this.lastResponse = null;
    this.lastTranscript = '';
    this.activeAnnotations = emptyAnnotations();
    const sessionId = crypto.randomUUID();
    this.activeSessionId = sessionId;
    this.cancellation.startSession(sessionId);
    this.cancellation.registerCleanup(() => {
      this.ports.onAudioCommand('cancel', sessionId);
      this.ports.onStopTtsAudio();
    });

    this.ports.logger.info('Orchestrator', 'Session started (push-to-talk)', { sessionId });
    this.transition('LISTENING', 'Listening');
    this.ports.onAudioCommand('start', sessionId);
  }

  stopPushToTalk(): void {
    if (this.state !== 'LISTENING' || !this.activeSessionId) {
      return;
    }
    this.ports.logger.info('Orchestrator', 'Push-to-talk released', { sessionId: this.activeSessionId });
    this.ports.onAudioCommand('stop', this.activeSessionId);
  }

  async handleCapturedAudio(sessionId: string, audio: AudioBufferInput): Promise<void> {
    if (!this.cancellation.isActive(sessionId) || this.state !== 'LISTENING') {
      return;
    }
    const signal = this.cancellation.startSession(sessionId);
    this.activeSessionId = sessionId;
    this.cancellation.registerCleanup(() => this.ports.onStopTtsAudio());

    try {
      const settings = this.ports.settingsRepo.get();
      this.transition('TRANSCRIBING', 'Transcribing...');
      const stt = await this.ports.createSttProvider(settings, this.ports.secretStore);

      if (settings.privacyMode === 'local_only' && !stt.isLocal) {
        throw new Error(`Privacy mode is Local Only, but STT provider "${stt.id}" uses cloud APIs.`);
      }

      const transcript = await stt.transcribe(audio, signal);
      if (!this.cancellation.isActive(sessionId)) return;
      if (!transcript.trim()) {
        throw new Error('No speech detected. Hold the shortcut while speaking or type a prompt.');
      }

      await this.runVisionAndResponsePipeline(sessionId, transcript.trim(), true, signal);
    } catch (err) {
      await this.handleSessionError(sessionId, err);
    } finally {
      // Wipe audio bytes reference
      audio.wavBytes.fill(0);
    }
  }

  async handleAudioCaptureError(sessionId: string, message: string): Promise<void> {
    if (!this.cancellation.isActive(sessionId) || this.state !== 'LISTENING') {
      return;
    }
    await this.handleSessionError(sessionId, new Error(message));
  }

  async submitTextPrompt(promptText: string, includeScreen = true): Promise<void> {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    const settings = this.ports.settingsRepo.get();
    if (settings.paused) {
      this.lastError = 'Clicky is paused. Resume from the tray or Control Center first.';
      await this.emitSnapshot();
      return;
    }

    if (this.state !== 'IDLE') {
      await this.cancelActive('superseded_by_text_prompt');
    }

    this.clearOverlayTimer();
    this.lastError = null;
    this.lastResponse = null;
    this.lastTranscript = '';
    this.activeAnnotations = emptyAnnotations();
    const sessionId = crypto.randomUUID();
    this.activeSessionId = sessionId;
    const signal = this.cancellation.startSession(sessionId);
    this.cancellation.registerCleanup(() => this.ports.onStopTtsAudio());

    this.ports.logger.info('Orchestrator', 'Text prompt session started', { sessionId, includeScreen });

    try {
      await this.runVisionAndResponsePipeline(sessionId, trimmed, includeScreen, signal);
    } catch (err) {
      await this.handleSessionError(sessionId, err);
    }
  }

  private async runVisionAndResponsePipeline(
    sessionId: string,
    transcript: string,
    includeScreen: boolean,
    signal: AbortSignal,
  ): Promise<void> {
    const settings = this.ports.settingsRepo.get();
    this.lastTranscript = transcript;

    let screenshot: ScreenshotContext | undefined;
    const displays = this.ports.getDisplays();
    const displayIds = displays.map((d) => d.displayId);

    try {
      if (includeScreen) {
        this.transition('CAPTURING', 'Capturing screen...');
        const captured = await this.ports.screenCapture.captureOnce(settings);
        screenshot = captured.screenshot;
        if (screenshot.redacted) {
          this.ports.logger.warn('Privacy', 'Screenshot redacted by blocked-window policy', {
            reason: screenshot.redactionReason,
          });
        }
      }

      if (!this.cancellation.isActive(sessionId)) return;

      const assistant = await this.ports.createAssistantProvider(settings, this.ports.secretStore, displayIds);
      if (settings.privacyMode === 'local_only' && !assistant.isLocal) {
        throw new Error(`Privacy mode is Local Only, but Vision provider "${assistant.id}" uses cloud APIs.`);
      }

      if (!assistant.isLocal && settings.privacyMode === 'cloud_with_confirmation') {
        const approved = await this.requestCloudConfirmation({
          sessionId,
          provider: assistant.id,
          hasScreenshot: Boolean(screenshot && !screenshot.redacted),
          transcriptLength: transcript.length,
          activeWindowTitle: screenshot?.activeWindowTitle,
        }, signal);
        if (!approved) {
          throw new Error('Cloud transmission declined by user.');
        }
      }

      this.transition('THINKING', 'Thinking...');

      const context: SessionContext = {
        sessionId,
        startedAt: new Date().toISOString(),
        transcript,
        screenshot,
        recentTurns: this.recentTurns.slice(-4),
        preferences: {
          responseMode: settings.responseMode,
          localOnly: settings.privacyMode === 'local_only',
        },
      };

      let finalStructured: AssistantStructuredResponse | null = null;
      let streamedText = '';

      for await (const chunk of assistant.streamResponse(context, signal)) {
        if (!this.cancellation.isActive(sessionId)) return;
        if (chunk.type === 'delta' && chunk.textDelta) {
          streamedText += chunk.textDelta;
        } else if (chunk.type === 'complete' && chunk.structured) {
          finalStructured = chunk.structured;
        }
      }

      if (!finalStructured) {
        finalStructured = {
          answer: streamedText.trim() || 'No response received.',
          mode: 'companion',
          annotations: emptyAnnotations(),
        };
      }

      // Ground and validate all coordinates against current displays
      finalStructured.annotations = this.validateAnnotations(finalStructured.annotations, displays);
      this.lastResponse = finalStructured;
      this.activeAnnotations = finalStructured.annotations;

      // Record brief context in memory (and opt-in disk if user enabled)
      const now = new Date().toISOString();
      this.recentTurns.push({ role: 'user', text: transcript, timestamp: now });
      this.recentTurns.push({ role: 'assistant', text: finalStructured.answer, timestamp: now });
      if (this.recentTurns.length > 8) {
        this.recentTurns = this.recentTurns.slice(-8);
      }

      this.ports.sessionRepo.append(
        {
          id: sessionId,
          timestamp: now,
          transcript,
          answer: finalStructured.answer,
          mode: finalStructured.mode,
          pointsCount:
            finalStructured.annotations.points.length +
            finalStructured.annotations.arrows.length +
            finalStructured.annotations.boxes.length +
            finalStructured.annotations.drawings.length +
            finalStructured.annotations.stickyNotes.length +
            finalStructured.annotations.diagrams.length +
            finalStructured.annotations.vectorDiagrams.length,
        },
        settings.saveHistoryOptIn,
      );

      // Handle agent proposal if returned (never auto-execute without confirmation!)
      if (finalStructured.agentProposal) {
        this.activeAgentProposal = finalStructured.agentProposal;
        this.activeAgentStatus = {
          id: finalStructured.agentProposal.id,
          title: finalStructured.agentProposal.title,
          status: 'awaiting_confirmation',
          detail: 'Awaiting your approval in Control Center',
          progress: 0,
        };
      }

      const hasAnnotations = this.hasActiveOverlayGraphics();
      if (hasAnnotations) {
        this.transition('POINTING', 'Showing on screen');
      }

      // Speak answer if voice response enabled and not muted
      if (
        !settings.muted &&
        (settings.responseMode === 'voice' || settings.responseMode === 'both') &&
        settings.ttsProvider !== 'none' &&
        finalStructured.answer.trim()
      ) {
        this.transition('SPEAKING', 'Speaking');
        try {
          const tts = await this.ports.createTtsProvider(settings, this.ports.secretStore);
          if (settings.privacyMode === 'local_only' && !tts.isLocal) {
            this.ports.logger.warn('Privacy', 'Skipped cloud TTS in local_only mode');
          } else {
            const speech: TtsSpeechResult = await tts.speak(finalStructured.answer, signal);
            if (!speech.handledNatively && speech.audioBase64 && speech.mimeType) {
              await this.ports.onPlayTtsAudio(speech.audioBase64, speech.mimeType);
            }
          }
        } catch (ttsErr) {
          this.ports.logger.warn('TTS', 'TTS playback error (text answer preserved)', {
            err: ttsErr instanceof Error ? ttsErr.message : String(ttsErr),
          });
        }
      }

      if (this.cancellation.isActive(sessionId)) {
        this.cancellation.clearIfMatch(sessionId);
        this.activeSessionId = null;
        this.transition('IDLE', 'Ready');
        this.scheduleOverlayAutoClear();
      }
    } finally {
      // Ensure screenshot base64 buffer is cleared from memory immediately
      if (screenshot) {
        screenshot.base64Data = '';
      }
    }
  }

  private validateAnnotations(
    bundle: SpatialAnnotationBundle,
    displays: DisplayDescriptor[],
  ): SpatialAnnotationBundle {
    const validPoints = bundle.points.filter((p) => {
      const res = CoordinateMapper.mapPoint(displays, p.displayId, p.xNorm, p.yNorm);
      return res.ok;
    });
    const validArrows = bundle.arrows.filter((a) => {
      const from = CoordinateMapper.mapPoint(displays, a.displayId, a.fromXNorm, a.fromYNorm);
      const to = CoordinateMapper.mapPoint(displays, a.displayId, a.toXNorm, a.toYNorm);
      return from.ok && to.ok;
    });
    const validBoxes = bundle.boxes.filter((b) => {
      const mapped = CoordinateMapper.mapBox(displays, b.displayId, b.xNorm, b.yNorm, b.widthNorm, b.heightNorm);
      return mapped.ok;
    });

    return {
      points: validPoints,
      arrows: validArrows,
      boxes: validBoxes,
      drawings: bundle.drawings.filter((d) => displays.some((disp) => disp.displayId === d.displayId)),
      stickyNotes: bundle.stickyNotes.filter((n) => displays.some((disp) => disp.displayId === n.displayId)),
      diagrams: bundle.diagrams.filter((dg) => displays.some((disp) => disp.displayId === dg.displayId)),
      vectorDiagrams: bundle.vectorDiagrams.filter((dg) => displays.some((disp) => disp.displayId === dg.displayId)),
    };
  }

  private requestCloudConfirmation(req: CloudConfirmationRequest, signal: AbortSignal): Promise<boolean> {
    this.pendingCloudConfirmation = req;
    this.emitOverlay();
    void this.emitSnapshot();

    return new Promise((resolve) => {
      const onAbort = () => {
        this.pendingCloudConfirmation = null;
        this.cloudConfirmResolver = null;
        resolve(false);
      };
      signal.addEventListener('abort', onAbort, { once: true });
      this.cloudConfirmResolver = (approved: boolean) => {
        signal.removeEventListener('abort', onAbort);
        this.pendingCloudConfirmation = null;
        this.cloudConfirmResolver = null;
        resolve(approved);
      };
    });
  }

  resolveCloudConfirmation(approved: boolean, rememberAlwaysAllow = false): void {
    if (rememberAlwaysAllow && approved) {
      this.ports.settingsRepo.update({ privacyMode: 'cloud_allowed' });
    }
    if (this.cloudConfirmResolver) {
      this.cloudConfirmResolver(approved);
    } else {
      this.pendingCloudConfirmation = null;
    }
    void this.emitSnapshot();
  }

  async approveAndRunAgent(proposalId?: string): Promise<void> {
    const proposal = this.activeAgentProposal;
    if (!proposal || (proposalId && proposal.id !== proposalId)) return;

    const settings = this.ports.settingsRepo.get();
    const sessionId = `agent-${proposal.id}`;
    this.activeSessionId = sessionId;
    const signal = this.cancellation.startSession(sessionId);

    this.activeAgentStatus = {
      id: proposal.id,
      title: proposal.title,
      status: 'running',
      detail: 'Launching Agent Mode...',
      progress: 0.1,
    };
    this.transition('AGENT_EXECUTING', 'Agent Mode');

    try {
      const result = await this.ports.agentRunner.execute(
        proposal,
        settings.agentWorkspaceDir,
        (progressStatus) => {
          this.activeAgentStatus = progressStatus;
          this.emitOverlay();
          void this.emitSnapshot();
        },
        signal,
      );
      this.activeAgentStatus = result;
      this.activeAgentProposal = null;
      this.lastResponse = {
        answer: result.detail,
        mode: 'agent',
        annotations: this.activeAnnotations,
      };
      this.cancellation.clearIfMatch(sessionId);
      this.activeSessionId = null;
      this.transition('IDLE', 'Ready');
      this.scheduleOverlayAutoClear();
    } catch (err) {
      this.activeAgentStatus = {
        id: proposal.id,
        title: proposal.title,
        status: 'failed',
        detail: err instanceof Error ? err.message : String(err),
        progress: 0,
      };
      await this.handleSessionError(sessionId, err);
    }
  }

  dismissAgentProposal(): void {
    this.activeAgentProposal = null;
    this.activeAgentStatus = null;
    this.emitOverlay();
    void this.emitSnapshot();
  }

  /**
   * Injects synthetic spatial annotations for the Overlay Test Lab without any AI/network call.
   */
  showSyntheticOverlayTest(bundle: SpatialAnnotationBundle, label = 'Synthetic overlay test'): void {
    this.clearOverlayTimer();
    const displays = this.ports.getDisplays();
    this.activeAnnotations = this.validateAnnotations(bundle, displays);
    this.lastError = null;
    this.lastResponse = {
      answer: label,
      mode: 'companion',
      annotations: this.activeAnnotations,
    };
    this.emitOverlay();
    void this.emitSnapshot();
    this.scheduleOverlayAutoClear();
  }

  clearOverlayGraphics(): void {
    this.clearOverlayTimer();
    this.activeAnnotations = emptyAnnotations();
    this.activeAgentStatus = null;
    this.lastError = null;
    this.emitOverlay();
    void this.emitSnapshot();
  }

  private async handleSessionError(sessionId: string, err: unknown): Promise<void> {
    const message = err instanceof Error ? err.message : String(err);
    this.ports.logger.error('Orchestrator', 'Session error', { sessionId, error: message });
    this.lastError = message;
    this.cancellation.clearIfMatch(sessionId);
    this.activeSessionId = null;
    this.transition('CLEANUP', 'Cleaning up...');
    this.transition('IDLE', 'Ready');
    this.scheduleOverlayAutoClear();
  }

  async cancelActive(reason = 'user_cancelled'): Promise<void> {
    this.clearOverlayTimer();
    if (this.cloudConfirmResolver) {
      this.cloudConfirmResolver(false);
    }
    this.ports.logger.info('Orchestrator', 'Cancelling active session', { reason });
    this.transition('CLEANUP', 'Cancelling...');
    await this.cancellation.cancelActive(reason);
    this.activeSessionId = null;
    this.activeAnnotations = emptyAnnotations();
    this.lastError = null;
    if (this.activeAgentStatus?.status === 'running' || this.activeAgentStatus?.status === 'awaiting_confirmation') {
      this.activeAgentStatus = { ...this.activeAgentStatus, status: 'cancelled', detail: 'Cancelled' };
    }
    this.transition('IDLE', 'Ready');
  }
}
