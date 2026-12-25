import { AssistantChunk, SessionContext } from '../../shared/types';
import { PromptBuilder } from '../core/prompt-builder';
import { ResponseParser } from '../core/response-parser';
import { IAssistantProvider } from './interfaces';

const VISION_TIMEOUT_MS = 45000;
const OLLAMA_TIMEOUT_MS = 60000;
const OLLAMA_MAX_RESPONSE_TOKENS = 160;
const OLLAMA_MAX_DIAGRAM_RESPONSE_TOKENS = 1024;

function mergeSignalWithTimeout(parent: AbortSignal, timeoutMs: number): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort(parent.reason);
  if (parent.aborted) {
    controller.abort(parent.reason);
  } else {
    parent.addEventListener('abort', onParentAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort('vision_timeout'), timeoutMs);
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      parent.removeEventListener('abort', onParentAbort);
    },
  };
}

export interface OllamaInspectionResult {
  reachable: boolean;
  models: string[];
  visionModels: string[];
}

export async function inspectOllamaCapabilities(baseUrl: string): Promise<OllamaInspectionResult> {
  try {
    const resp = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(2000) });
    if (!resp.ok) return { reachable: false, models: [], visionModels: [] };
    const data = (await resp.json()) as { models?: Array<{ name: string; details?: { families?: string[] } }> };
    const models = (data.models ?? []).map((m) => m.name);
    const visionModels: string[] = [];

    for (const m of data.models ?? []) {
      const lower = m.name.toLowerCase();
      const families = (m.details?.families ?? []).map((f) => f.toLowerCase());
      const hasVisionFamily =
        families.some((f) => f.includes('clip') || f.includes('vision') || f.includes('mllama')) ||
        lower.includes('llava') ||
        lower.includes('moondream') ||
        lower.includes('vl') ||
        lower.includes('vision') ||
        lower.includes('minicpm-v') ||
        lower.includes('bakllava');
      if (hasVisionFamily) {
        visionModels.push(m.name);
      } else {
        // Verify via /api/show capabilities if available
        try {
          const showResp = await fetch(`${baseUrl}/api/show`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: m.name }),
            signal: AbortSignal.timeout(1500),
          });
          if (showResp.ok) {
            const showData = (await showResp.json()) as { capabilities?: string[] };
            if (Array.isArray(showData.capabilities) && showData.capabilities.includes('vision')) {
              visionModels.push(m.name);
            }
          }
        } catch {
          // Ignore per-model check errors
        }
      }
    }

    return { reachable: true, models, visionModels };
  } catch {
    return { reachable: false, models: [], visionModels: [] };
  }
}

export class OllamaVisionProvider implements IAssistantProvider {
  readonly id = 'ollama';
  readonly isLocal = true;

  constructor(
    private readonly baseUrl: string,
    private readonly model: string,
    private readonly validDisplayIds: string[],
  ) {}

  async *streamResponse(context: SessionContext, signal: AbortSignal): AsyncIterable<AssistantChunk> {
    const caps = await inspectOllamaCapabilities(this.baseUrl);
    if (!caps.reachable) {
      throw new Error(`Ollama is not reachable at ${this.baseUrl}`);
    }
    if (!caps.models.includes(this.model)) {
      throw new Error(`Ollama model "${this.model}" is not installed. Installed: ${caps.models.join(', ') || 'none'}`);
    }
    if (context.screenshot && !context.screenshot.redacted && !caps.visionModels.includes(this.model)) {
      throw new Error(
        `Ollama model "${this.model}" does not advertise vision capability. Pull a vision model like "moondream" or "qwen2.5vl:3b".`,
      );
    }

    const displayId = context.screenshot?.displayId ?? this.validDisplayIds[0] ?? 'DISPLAY-1';
    const systemPrompt = PromptBuilder.buildOllamaSystemPrompt(displayId);
    const userPrompt = PromptBuilder.buildUserPrompt({
      ...context,
      recentTurns: context.recentTurns
        .filter((turn) => turn.role === 'user')
        .slice(-2)
        .map((turn) => ({ ...turn, text: turn.text.slice(0, 160) })),
    });
    const asksForWorkedSolution =
      /\b(?:solve|calculate|compute|work\s+(?:it\s+)?out|evaluate|simplify|differentiate|integrate|factor|expand|prove)\b|\bfind\s+(?:the\s+)?(?:value|solution|[a-z])\b/i.test(
        context.transcript,
      ) ||
      Boolean(
        !context.screenshot &&
          /\b(?:explain|teach|walk me through|break down)\b/i.test(context.transcript),
      );
    const asksForDiagram =
      /\b(diagram|flowchart|draw(?:ing)?|sketch|illustrat(?:e|ion)|visual(?:ly|i[sz](?:e|ation))?|chart|3d|3[- ]d|three[- ]d|three[- ]dimensional|model)\b/i.test(
        context.transcript,
      ) ||
      asksForWorkedSolution ||
      Boolean(
        context.screenshot &&
          /\b(explain|show me|what is|what's|how does|how do|walk me through|break down)\b/i.test(context.transcript),
      );

    const images =
      context.screenshot && !context.screenshot.redacted && context.screenshot.base64Data
        ? [context.screenshot.base64Data]
        : undefined;

    const { signal: reqSignal, cleanup } = mergeSignalWithTimeout(signal, OLLAMA_TIMEOUT_MS);
    try {
      const resp = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: reqSignal,
        body: JSON.stringify({
          model: this.model,
          stream: true,
          messages: [
            { role: 'user', content: `${systemPrompt}\n\n${userPrompt}`, ...(images ? { images } : {}) },
          ],
          options: {
            num_predict: asksForDiagram ? OLLAMA_MAX_DIAGRAM_RESPONSE_TOKENS : OLLAMA_MAX_RESPONSE_TOKENS,
          },
        }),
      });
      if (!resp.ok || !resp.body) {
        throw new Error(`Ollama returned HTTP ${resp.status}`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let fullText = '';
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const chunk = JSON.parse(trimmed) as { message?: { content?: string } };
            const delta = chunk.message?.content ?? '';
            if (delta) {
              fullText += delta;
              yield { type: 'delta', textDelta: delta };
            }
          } catch {
            // Skip partial JSON line
          }
        }
      }

      const structured = ResponseParser.parse(fullText, displayId, this.validDisplayIds, context.transcript);
      if (!structured.answer.trim()) {
        throw new Error('Ollama returned an empty response.');
      }
      yield { type: 'complete', structured };
    } catch (error) {
      if (reqSignal.aborted && !signal.aborted) {
        throw new Error('Ollama did not answer within 60 seconds. This local model may be too slow for this screen.');
      }
      throw error;
    } finally {
      cleanup();
    }
  }
}

async function* streamOpenAiCompatibleVision(
  endpoint: string,
  providerName: string,
  apiKey: string,
  model: string,
  validDisplayIds: string[],
  context: SessionContext,
  signal: AbortSignal,
  maxCompletionTokens?: number,
  reasoningFormat?: 'hidden',
): AsyncIterable<AssistantChunk> {
  if (!apiKey) throw new Error(`${providerName} API key is not configured.`);
  const displayId = context.screenshot?.displayId ?? validDisplayIds[0] ?? 'DISPLAY-1';
  const systemPrompt = PromptBuilder.buildSystemPrompt(displayId);
  const userPrompt = PromptBuilder.buildUserPrompt(context);

  const userContent: Array<Record<string, unknown>> = [{ type: 'text', text: userPrompt }];
  if (context.screenshot && !context.screenshot.redacted && context.screenshot.base64Data) {
    userContent.push({
      type: 'image_url',
      image_url: {
        url: `data:${context.screenshot.mimeType};base64,${context.screenshot.base64Data}`,
        detail: 'high',
      },
    });
  }

  const { signal: reqSignal, cleanup } = mergeSignalWithTimeout(signal, VISION_TIMEOUT_MS);
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: reqSignal,
      body: JSON.stringify({
        model,
        stream: true,
        response_format: { type: 'json_object' },
        ...(reasoningFormat ? { reasoning_format: reasoningFormat } : {}),
        ...(maxCompletionTokens ? { max_completion_tokens: maxCompletionTokens } : {}),
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent },
        ],
      }),
    });
    if (!resp.ok || !resp.body) {
      const errBody = await resp.text().catch(() => '');
      let details = errBody.slice(0, 500);
      try {
        const parsed = JSON.parse(errBody) as { error?: { message?: unknown } };
        if (typeof parsed.error?.message === 'string') {
          details = parsed.error.message.slice(0, 500);
        }
      } catch {
        // Keep the bounded raw response when the provider does not return JSON.
      }
      throw new Error(`${providerName} HTTP ${resp.status}: ${details}`);
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let finishReason: string | undefined;
    const parseDelta = (line: string): string => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) return '';
      const payload = trimmed.slice(5).trim();
      if (payload === '[DONE]') return '';
      let parsed: {
        error?: { message?: unknown };
        choices?: Array<{
          delta?: { content?: unknown };
          finish_reason?: unknown;
        }>;
      };
      try {
        parsed = JSON.parse(payload) as typeof parsed;
      } catch {
        return '';
      }
      const errorMessage = parsed.error?.message;
      if (typeof errorMessage === 'string' && errorMessage.trim()) {
        throw new Error(`${providerName} stream error: ${errorMessage.slice(0, 500)}`);
      }
      const choice = parsed.choices?.[0];
      if (typeof choice?.finish_reason === 'string') finishReason = choice.finish_reason;
      return typeof choice?.delta?.content === 'string' ? choice.delta.content : '';
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const delta = parseDelta(line);
        if (!delta) continue;
        fullText += delta;
        yield { type: 'delta', textDelta: delta };
      }
    }

    buffer += decoder.decode();
    for (const line of buffer.split('\n')) {
      const delta = parseDelta(line);
      if (!delta) continue;
      fullText += delta;
      yield { type: 'delta', textDelta: delta };
    }
    if (!fullText.trim()) {
      if (finishReason === 'length') {
        throw new Error(`${providerName} stopped at the output token limit before producing an answer.`);
      }
      throw new Error(`${providerName} returned an empty response.`);
    }

    const structured = ResponseParser.parse(fullText, displayId, validDisplayIds, context.transcript);
    yield { type: 'complete', structured };
  } finally {
    cleanup();
  }
}

export class OpenAiVisionProvider implements IAssistantProvider {
  readonly id = 'openai';
  readonly isLocal = false;

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly validDisplayIds: string[],
  ) {}

  async *streamResponse(context: SessionContext, signal: AbortSignal): AsyncIterable<AssistantChunk> {
    yield* streamOpenAiCompatibleVision(
      'https://api.openai.com/v1/chat/completions',
      'OpenAI',
      this.apiKey,
      this.model,
      this.validDisplayIds,
      context,
      signal,
    );
  }
}

export class GroqVisionProvider implements IAssistantProvider {
  readonly id = 'groq';
  readonly isLocal = false;

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly validDisplayIds: string[],
  ) {}

  async *streamResponse(context: SessionContext, signal: AbortSignal): AsyncIterable<AssistantChunk> {
    const needsExpandedResponse =
      /\b(?:3d|3[- ]d|three[- ]d|vector|diagram|flowchart|solve|calculate|compute|explain|how|why)\b/i.test(
        context.transcript,
      );
    yield* streamOpenAiCompatibleVision(
      'https://api.groq.com/openai/v1/chat/completions',
      'Groq',
      this.apiKey,
      this.model,
      this.validDisplayIds,
      context,
      signal,
      needsExpandedResponse ? 900 : 512,
      'hidden',
    );
  }
}

export class AnthropicVisionProvider implements IAssistantProvider {
  readonly id = 'anthropic';
  readonly isLocal = false;

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly validDisplayIds: string[],
  ) {}

  async *streamResponse(context: SessionContext, signal: AbortSignal): AsyncIterable<AssistantChunk> {
    if (!this.apiKey) throw new Error('Anthropic API key is not configured.');
    const displayId = context.screenshot?.displayId ?? this.validDisplayIds[0] ?? 'DISPLAY-1';
    const systemPrompt = PromptBuilder.buildSystemPrompt(displayId);
    const userPrompt = PromptBuilder.buildUserPrompt(context);

    const contentBlocks: Array<Record<string, unknown>> = [];
    if (context.screenshot && !context.screenshot.redacted && context.screenshot.base64Data) {
      contentBlocks.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: context.screenshot.mimeType,
          data: context.screenshot.base64Data,
        },
      });
    }
    contentBlocks.push({ type: 'text', text: userPrompt });

    const { signal: reqSignal, cleanup } = mergeSignalWithTimeout(signal, VISION_TIMEOUT_MS);
    try {
      const resp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': '2023-06-01',
        },
        signal: reqSignal,
        body: JSON.stringify({
          model: this.model,
          max_tokens: 1400,
          stream: true,
          system: systemPrompt,
          messages: [{ role: 'user', content: contentBlocks }],
        }),
      });
      if (!resp.ok || !resp.body) {
        const errBody = await resp.text().catch(() => '');
        throw new Error(`Anthropic HTTP ${resp.status}: ${errBody.slice(0, 180)}`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          try {
            const parsed = JSON.parse(payload) as {
              type?: string;
              delta?: { type?: string; text?: string };
            };
            if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
              fullText += parsed.delta.text;
              yield { type: 'delta', textDelta: parsed.delta.text };
            }
          } catch {
            // ignore partial SSE line
          }
        }
      }

      const structured = ResponseParser.parse(fullText, displayId, this.validDisplayIds, context.transcript);
      yield { type: 'complete', structured };
    } finally {
      cleanup();
    }
  }
}

export class GeminiVisionProvider implements IAssistantProvider {
  readonly id = 'gemini';
  readonly isLocal = false;

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly validDisplayIds: string[],
  ) {}

  async *streamResponse(context: SessionContext, signal: AbortSignal): AsyncIterable<AssistantChunk> {
    if (!this.apiKey) throw new Error('Gemini API key is not configured.');
    const displayId = context.screenshot?.displayId ?? this.validDisplayIds[0] ?? 'DISPLAY-1';
    const systemPrompt = PromptBuilder.buildSystemPrompt(displayId);
    const userPrompt = PromptBuilder.buildUserPrompt(context);

    const parts: Array<Record<string, unknown>> = [{ text: userPrompt }];
    if (context.screenshot && !context.screenshot.redacted && context.screenshot.base64Data) {
      parts.push({
        inlineData: {
          mimeType: context.screenshot.mimeType,
          data: context.screenshot.base64Data,
        },
      });
    }

    const { signal: reqSignal, cleanup } = mergeSignalWithTimeout(signal, VISION_TIMEOUT_MS);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: reqSignal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      });
      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        throw new Error(`Gemini HTTP ${resp.status}: ${errBody.slice(0, 180)}`);
      }
      const data = (await resp.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const fullText = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      if (fullText) {
        yield { type: 'delta', textDelta: fullText };
      }
      const structured = ResponseParser.parse(fullText, displayId, this.validDisplayIds, context.transcript);
      yield { type: 'complete', structured };
    } finally {
      cleanup();
    }
  }
}
