import { afterEach, describe, expect, it, vi } from 'vitest';
import { GroqVisionProvider, OpenAiVisionProvider } from '../electron/providers/vision-providers';
import { AssistantChunk, SessionContext } from '../shared/types';

describe('GroqVisionProvider', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends a vision request to Groq and parses its streamed JSON response', async () => {
    let requestUrl = '';
    let requestInit: RequestInit | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        requestUrl = String(input);
        requestInit = init;
        const event = {
          choices: [{ delta: { content: '{"answer":"Groq vision works.","annotations":{}}' } }],
        };
        return new Response(`data: ${JSON.stringify(event)}\n\ndata: [DONE]\n\n`, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }),
    );

    const context: SessionContext = {
      sessionId: 'groq-test',
      startedAt: new Date().toISOString(),
      transcript: 'Describe the screen.',
      screenshot: {
        displayId: 'DISPLAY-1',
        widthPx: 640,
        heightPx: 480,
        capturedAt: new Date().toISOString(),
        mimeType: 'image/jpeg',
        base64Data: 'aW1hZ2U=',
      },
      recentTurns: [],
      preferences: { responseMode: 'both', localOnly: false },
    };

    const provider = new GroqVisionProvider('test-groq-key', 'qwen/qwen3.8-27b', ['DISPLAY-1']);
    const chunks: AssistantChunk[] = [];
    for await (const chunk of provider.streamResponse(context, new AbortController().signal)) {
      chunks.push(chunk);
    }

    expect(requestUrl).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(new Headers(requestInit?.headers).get('Authorization')).toBe('Bearer test-groq-key');
    const body = JSON.parse(String(requestInit?.body)) as {
      model: string;
      response_format: { type: string };
      reasoning_format: string;
      max_completion_tokens: number;
      messages: Array<{ role: string; content: string | Array<{ image_url?: { url?: string } }> }>;
    };
    expect(body.model).toBe('qwen/qwen3.8-27b');
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.reasoning_format).toBe('hidden');
    expect(body.max_completion_tokens).toBe(512);
    const userContent = body.messages[1].content as Array<{ image_url?: { url?: string } }>;
    expect(userContent[1].image_url?.url).toBe('data:image/jpeg;base64,aW1hZ2U=');
    expect(chunks[chunks.length - 1]).toMatchObject({
      type: 'complete',
      structured: { answer: 'Groq vision works.' },
    });
  });

  it('keeps the existing OpenAI-compatible provider on the OpenAI endpoint', async () => {
    let requestUrl = '';
    let requestBody: Record<string, unknown> | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        requestUrl = String(input);
        requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        const event = {
          choices: [{ delta: { content: '{"answer":"OpenAI vision works."}' } }],
        };
        return new Response(`data: ${JSON.stringify(event)}\n\ndata: [DONE]\n\n`, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }),
    );

    const context: SessionContext = {
      sessionId: 'openai-test',
      startedAt: new Date().toISOString(),
      transcript: 'Describe the screen.',
      recentTurns: [],
      preferences: { responseMode: 'text', localOnly: false },
    };
    const provider = new OpenAiVisionProvider('test-openai-key', 'gpt-4o-mini', ['DISPLAY-1']);
    const chunks: AssistantChunk[] = [];
    for await (const chunk of provider.streamResponse(context, new AbortController().signal)) {
      chunks.push(chunk);
    }

    expect(requestUrl).toBe('https://api.openai.com/v1/chat/completions');
    expect(requestBody?.max_completion_tokens).toBeUndefined();
    expect(chunks[chunks.length - 1]).toMatchObject({
      type: 'complete',
      structured: { answer: 'OpenAI vision works.' },
    });
  });

  it('keeps ordinary Groq answers within the smaller token budget', async () => {
    let requestBody: Record<string, unknown> | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
        requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(
          `data: ${JSON.stringify({ choices: [{ delta: { content: '{"answer":"A short answer.","annotations":{}}' } }] })}\n\n`,
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      }),
    );

    const context: SessionContext = {
      sessionId: 'groq-short-answer-test',
      startedAt: new Date().toISOString(),
      transcript: 'What time is it?',
      recentTurns: [],
      preferences: { responseMode: 'text', localOnly: false },
    };
    const provider = new GroqVisionProvider('test-groq-key', 'qwen/qwen3.8-27b', ['DISPLAY-1']);
    for await (const _chunk of provider.streamResponse(context, new AbortController().signal)) {
      void _chunk;
    }

    expect(requestBody?.max_completion_tokens).toBe(512);
    expect(requestBody?.reasoning_format).toBe('hidden');
  });

  it('uses a bounded larger token budget for plain-language how-it-works requests', async () => {
    let requestBody: Record<string, unknown> | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
        requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(
          `data: ${JSON.stringify({ choices: [{ delta: { content: '{"answer":"Air flows through the compressor, combustor, and turbine.","annotations":{}}' } }] })}\n\n`,
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      }),
    );

    const context: SessionContext = {
      sessionId: 'groq-3d-diagram-test',
      startedAt: new Date().toISOString(),
      transcript: 'How does a jet engine work?',
      recentTurns: [],
      preferences: { responseMode: 'text', localOnly: false },
    };
    const provider = new GroqVisionProvider('test-groq-key', 'qwen/qwen3.8-27b', ['DISPLAY-1']);
    for await (const _chunk of provider.streamResponse(context, new AbortController().signal)) {
      void _chunk;
    }

    expect(requestBody?.max_completion_tokens).toBe(900);
    expect(requestBody?.reasoning_format).toBe('hidden');
  });

  it('parses a final Groq SSE data line without a trailing newline', async () => {
    const event = {
      choices: [{ delta: { content: '{"answer":"Bat and ball prices solved.","annotations":{}}' } }],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(`data: ${JSON.stringify(event)}`, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      })),
    );

    const context: SessionContext = {
      sessionId: 'groq-final-line-test',
      startedAt: new Date().toISOString(),
      transcript: 'Solve the problem.',
      recentTurns: [],
      preferences: { responseMode: 'text', localOnly: false },
    };
    const provider = new GroqVisionProvider('test-groq-key', 'qwen/qwen3.8-27b', ['DISPLAY-1']);
    const chunks: AssistantChunk[] = [];
    for await (const chunk of provider.streamResponse(context, new AbortController().signal)) {
      chunks.push(chunk);
    }

    expect(chunks[chunks.length - 1]).toMatchObject({
      type: 'complete',
      structured: { answer: 'Bat and ball prices solved.' },
    });
  });

  it('surfaces an empty Groq stream instead of returning a blank successful response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('data: [DONE]\n\n', {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      })),
    );

    const context: SessionContext = {
      sessionId: 'groq-empty-stream-test',
      startedAt: new Date().toISOString(),
      transcript: 'Solve the problem.',
      recentTurns: [],
      preferences: { responseMode: 'text', localOnly: false },
    };
    const provider = new GroqVisionProvider('test-groq-key', 'qwen/qwen3.8-27b', ['DISPLAY-1']);

    await expect(async () => {
      for await (const _chunk of provider.streamResponse(context, new AbortController().signal)) {
        void _chunk;
      }
    }).rejects.toThrow('Groq returned an empty response.');
  });

  it('surfaces errors sent inside a successful Groq SSE response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(
        `data: ${JSON.stringify({ error: { message: 'Output token limit reached.' } })}\n\ndata: [DONE]\n\n`,
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      )),
    );

    const context: SessionContext = {
      sessionId: 'groq-stream-error-test',
      startedAt: new Date().toISOString(),
      transcript: 'Explain this screen.',
      recentTurns: [],
      preferences: { responseMode: 'text', localOnly: false },
    };
    const provider = new GroqVisionProvider('test-groq-key', 'qwen/qwen3.8-27b', ['DISPLAY-1']);

    await expect(async () => {
      for await (const _chunk of provider.streamResponse(context, new AbortController().signal)) {
        void _chunk;
      }
    }).rejects.toThrow('Groq stream error: Output token limit reached.');
  });

  it('reports when Groq ends without answer text due to its output token limit', async () => {
    const event = { choices: [{ delta: {}, finish_reason: 'length' }] };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(`data: ${JSON.stringify(event)}\n\n`, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      })),
    );

    const context: SessionContext = {
      sessionId: 'groq-token-limit-test',
      startedAt: new Date().toISOString(),
      transcript: 'Explain this screen.',
      recentTurns: [],
      preferences: { responseMode: 'text', localOnly: false },
    };
    const provider = new GroqVisionProvider('test-groq-key', 'qwen/qwen3.8-27b', ['DISPLAY-1']);

    await expect(async () => {
      for await (const _chunk of provider.streamResponse(context, new AbortController().signal)) {
        void _chunk;
      }
    }).rejects.toThrow('Groq stopped at the output token limit before producing an answer.');
  });

  it('surfaces Groq rate-limit details from its JSON error response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(
        JSON.stringify({ error: { message: 'Output tokens per minute (OTPM) limit exceeded.' } }),
        { status: 429, headers: { 'Content-Type': 'application/json' } },
      )),
    );

    const context: SessionContext = {
      sessionId: 'groq-rate-limit-test',
      startedAt: new Date().toISOString(),
      transcript: 'Describe the screen.',
      recentTurns: [],
      preferences: { responseMode: 'text', localOnly: false },
    };
    const provider = new GroqVisionProvider('test-groq-key', 'qwen/qwen3.8-27b', ['DISPLAY-1']);

    await expect(async () => {
      for await (const _chunk of provider.streamResponse(context, new AbortController().signal)) {
        void _chunk;
      }
    }).rejects.toThrow('Groq HTTP 429: Output tokens per minute (OTPM) limit exceeded.');
  });
});
