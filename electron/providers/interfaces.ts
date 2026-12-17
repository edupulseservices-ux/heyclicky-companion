import {
  AgentTaskProposal,
  AgentTaskStatus,
  AssistantChunk,
  SessionContext,
} from '../../shared/types';

export interface AudioBufferInput {
  wavBytes: Uint8Array;
  mimeType: 'audio/wav' | 'audio/webm';
  durationMs: number;
}

export interface ITranscriptionProvider {
  readonly id: string;
  readonly isLocal: boolean;
  transcribe(audio: AudioBufferInput, signal: AbortSignal): Promise<string>;
}

export interface IAssistantProvider {
  readonly id: string;
  readonly isLocal: boolean;
  streamResponse(context: SessionContext, signal: AbortSignal): AsyncIterable<AssistantChunk>;
}

export interface TtsSpeechResult {
  handledNatively: boolean;
  audioBase64?: string;
  mimeType?: string;
}

export interface ITtsProvider {
  readonly id: string;
  readonly isLocal: boolean;
  speak(text: string, signal: AbortSignal): Promise<TtsSpeechResult>;
}

export interface IAgentRunner {
  execute(
    proposal: AgentTaskProposal,
    workspaceDir: string,
    onProgress: (status: AgentTaskStatus) => void,
    signal: AbortSignal,
  ): Promise<AgentTaskStatus>;
}
