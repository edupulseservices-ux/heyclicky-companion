export type SessionState =
  | 'IDLE'
  | 'LISTENING'
  | 'TRANSCRIBING'
  | 'CAPTURING'
  | 'THINKING'
  | 'POINTING'
  | 'SPEAKING'
  | 'AGENT_PLANNING'
  | 'AGENT_EXECUTING'
  | 'CLEANUP';

export type PrivacyMode = 'local_only' | 'cloud_with_confirmation' | 'cloud_allowed';
export type ResponseMode = 'text' | 'voice' | 'both';
export type AccentColor = 'orange' | 'red' | 'green' | 'blue' | 'yellow';

export type VisionProviderKind = 'ollama' | 'openai' | 'anthropic' | 'gemini' | 'groq';
export type SttProviderKind = 'local_whisper' | 'openai_whisper' | 'assemblyai';
export type TtsProviderKind = 'windows_sapi' | 'openai_tts' | 'elevenlabs' | 'none';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DisplayDescriptor {
  displayId: string;
  numericId: number;
  label: string;
  /** Logical virtual-desktop DIP bounds */
  bounds: Rect;
  /** Physical pixel bounds (bounds * scaleFactor) */
  pixelSize: { width: number; height: number };
  scaleFactor: number;
  isPrimary: boolean;
}

export interface MappedDisplayPoint {
  displayId: string;
  /** Pixel inside captured image */
  capturePixelX: number;
  capturePixelY: number;
  /** Logical virtual desktop coordinates for Electron overlay positioning */
  desktopDipX: number;
  desktopDipY: number;
  /** Local coordinates relative to the display overlay window */
  localDipX: number;
  localDipY: number;
}

export interface SpatialPoint {
  displayId: string;
  xNorm: number;
  yNorm: number;
  label: string;
  color?: AccentColor;
}

export interface SpatialArrow {
  displayId: string;
  fromXNorm: number;
  fromYNorm: number;
  toXNorm: number;
  toYNorm: number;
  label?: string;
  color?: AccentColor;
}

export interface SpatialBox {
  displayId: string;
  xNorm: number;
  yNorm: number;
  widthNorm: number;
  heightNorm: number;
  label?: string;
  style?: 'dashed' | 'solid';
  color?: AccentColor;
}

export type SpatialDrawShape =
  | {
      kind: 'line';
      displayId: string;
      x1Norm: number;
      y1Norm: number;
      x2Norm: number;
      y2Norm: number;
      color?: AccentColor;
      label?: string;
    }
  | {
      kind: 'circle';
      displayId: string;
      cxNorm: number;
      cyNorm: number;
      rNorm: number;
      color?: AccentColor;
      label?: string;
    }
  | {
      kind: 'polygon';
      displayId: string;
      points: Array<{ xNorm: number; yNorm: number }>;
      color?: AccentColor;
      label?: string;
    }
  | {
      kind: 'text';
      displayId: string;
      xNorm: number;
      yNorm: number;
      text: string;
      color?: AccentColor;
    };

export interface StickyNote {
  id: string;
  displayId: string;
  xNorm: number;
  yNorm: number;
  text: string;
  color?: 'yellow' | 'blue' | 'pink' | 'green';
}

export interface DiagramCallout {
  label: string;
  xNorm: number;
  yNorm: number;
  targetXNorm?: number;
  targetYNorm?: number;
}

export interface Diagram3DPart {
  shape: 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus';
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  rotationX: number;
  rotationY: number;
  rotationZ: number;
  color?: AccentColor;
}

export interface Diagram3DSpec {
  id: string;
  displayId: string;
  xNorm: number;
  yNorm: number;
  widthNorm: number;
  heightNorm: number;
  title: string;
  kind: 'hardware_board' | 'geometry_prism' | 'blueprint_aircraft' | 'flowchart_nodes' | 'custom_model';
  callouts: DiagramCallout[];
  parts?: Diagram3DPart[];
}

export interface VectorDiagramNode {
  label: string;
  xNorm: number;
  yNorm: number;
  widthNorm: number;
  heightNorm: number;
  shape: 'box' | 'ellipse' | 'diamond';
  color?: AccentColor;
}

export interface VectorDiagramEdge {
  fromNode: number;
  toNode: number;
  label?: string;
  arrow: boolean;
  color?: AccentColor;
}

export interface VectorDiagramSpec {
  id: string;
  displayId: string;
  xNorm: number;
  yNorm: number;
  widthNorm: number;
  heightNorm: number;
  title: string;
  nodes: VectorDiagramNode[];
  edges: VectorDiagramEdge[];
}

export interface SpatialAnnotationBundle {
  points: SpatialPoint[];
  arrows: SpatialArrow[];
  boxes: SpatialBox[];
  drawings: SpatialDrawShape[];
  stickyNotes: StickyNote[];
  diagrams: Diagram3DSpec[];
  vectorDiagrams: VectorDiagramSpec[];
}

export type AgentActionKind =
  | 'web_research'
  | 'write_markdown_report'
  | 'write_csv_table'
  | 'workspace_bundle';

export interface AgentTaskProposal {
  id: string;
  title: string;
  summary: string;
  kind: AgentActionKind;
  queryOrSpec: string;
  targetFilename: string;
  steps: string[];
  estimatedImpact: string;
}

export interface AgentTaskStatus {
  id: string;
  title: string;
  status: 'awaiting_confirmation' | 'running' | 'completed' | 'failed' | 'cancelled';
  detail: string;
  progress: number;
  outputPath?: string;
  outputPreview?: string;
}

export interface AssistantStructuredResponse {
  answer: string;
  mode: 'companion' | 'agent';
  annotations: SpatialAnnotationBundle;
  agentProposal?: AgentTaskProposal;
}

export interface AssistantChunk {
  type: 'delta' | 'complete';
  textDelta?: string;
  structured?: AssistantStructuredResponse;
}

export interface ScreenshotContext {
  displayId: string;
  widthPx: number;
  heightPx: number;
  capturedAt: string;
  mimeType: 'image/png' | 'image/jpeg';
  base64Data: string;
  activeWindowTitle?: string;
  activeProcessName?: string;
  redacted?: boolean;
  redactionReason?: string;
}

export interface ConversationTurn {
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

export interface SessionContext {
  sessionId: string;
  startedAt: string;
  transcript: string;
  screenshot?: ScreenshotContext;
  recentTurns: ConversationTurn[];
  preferences: {
    responseMode: ResponseMode;
    localOnly: boolean;
  };
}

export interface AppSettings {
  launchAtStartup: boolean;
  paused: boolean;
  muted: boolean;
  hotkey: string;
  cancelHotkey: string;
  selectedDisplayId: string; // 'active' or specific displayId
  responseMode: ResponseMode;
  privacyMode: PrivacyMode;
  blockedAppPatterns: string[];
  saveHistoryOptIn: boolean;
  overlayAutoClearMs: number;
  cursorBuddyEnabled: boolean;
  accentColor: AccentColor;
  visionProvider: VisionProviderKind;
  ollamaBaseUrl: string;
  ollamaModel: string;
  openaiModel: string;
  anthropicModel: string;
  geminiModel: string;
  groqModel: string;
  sttProvider: SttProviderKind;
  whisperCommandPath: string;
  whisperModelPath: string;
  ttsProvider: TtsProviderKind;
  windowsTtsVoice: string;
  windowsTtsRate: number;
  elevenLabsVoiceId: string;
  agentWorkspaceDir: string;
}

export type SecretKeyName =
  | 'openai_api_key'
  | 'anthropic_api_key'
  | 'gemini_api_key'
  | 'groq_api_key'
  | 'assemblyai_api_key'
  | 'elevenlabs_api_key';

export type SecretAvailability = Record<SecretKeyName, boolean>;

export interface ProviderStatusInfo {
  vision: { provider: VisionProviderKind; ready: boolean; detail: string; isLocal: boolean };
  stt: { provider: SttProviderKind; ready: boolean; detail: string; isLocal: boolean };
  tts: { provider: TtsProviderKind; ready: boolean; detail: string; isLocal: boolean };
  ollamaModels: string[];
  ollamaVisionModels: string[];
}

export interface OverlayStatePayload {
  sessionState: SessionState;
  sessionId: string | null;
  cursorDip: { x: number; y: number };
  audioLevel: number;
  accentColor: AccentColor;
  cursorBuddyEnabled: boolean;
  statusText: string;
  transcriptPreview: string;
  answerText: string;
  annotations: SpatialAnnotationBundle;
  agentTask: AgentTaskStatus | null;
  errorMessage: string | null;
  paused: boolean;
  muted: boolean;
}

export interface HistoryEntry {
  id: string;
  timestamp: string;
  transcript: string;
  answer: string;
  mode: 'companion' | 'agent';
  pointsCount: number;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  component: string;
  message: string;
}

export interface CloudConfirmationRequest {
  sessionId: string;
  provider: string;
  hasScreenshot: boolean;
  transcriptLength: number;
  activeWindowTitle?: string;
}

export interface AppSnapshot {
  state: SessionState;
  settings: AppSettings;
  secrets: SecretAvailability;
  providerStatus: ProviderStatusInfo;
  displays: DisplayDescriptor[];
  lastResponse: AssistantStructuredResponse | null;
  lastTranscript: string;
  lastError: string | null;
  activeAgentProposal: AgentTaskProposal | null;
  activeAgentStatus: AgentTaskStatus | null;
  pendingCloudConfirmation: CloudConfirmationRequest | null;
  history: HistoryEntry[];
  logs: LogEntry[];
  isElectron: boolean;
}
