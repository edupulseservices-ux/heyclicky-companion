import fs from 'node:fs';
import path from 'node:path';
import { AgentTaskProposal, AgentTaskStatus, AppSettings, SecretAvailability } from '../../shared/types';
import { ISecretStore } from '../storage/secret-store';
import { IAgentRunner } from './interfaces';

function resolveSafeWorkspacePath(workspaceDir: string, rawFilename: string): string {
  fs.mkdirSync(workspaceDir, { recursive: true });
  const baseName = path.basename(rawFilename).replace(/[^a-zA-Z0-9._-]/g, '-') || 'agent-output.md';
  const resolved = path.resolve(workspaceDir, baseName);
  const root = path.resolve(workspaceDir);
  if (!resolved.startsWith(root + path.sep) && resolved !== root) {
    throw new Error('Unsafe agent output path rejected.');
  }
  return resolved;
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchDuckDuckGoSnippets(query: string, signal: AbortSignal): Promise<Array<{ title: string; url: string; snippet: string }>> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'ClickyCompanion/1.0' },
    signal,
  });
  if (!resp.ok) return [];
  const html = await resp.text();
  const results: Array<{ title: string; url: string; snippet: string }> = [];
  const linkRegex = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRegex = /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;
  const links: Array<{ url: string; title: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = linkRegex.exec(html)) !== null && links.length < 8) {
    links.push({ url: m[1], title: stripHtml(m[2]) });
  }
  const snippets: string[] = [];
  while ((m = snippetRegex.exec(html)) !== null && snippets.length < 8) {
    snippets.push(stripHtml(m[1]));
  }
  for (let i = 0; i < links.length; i++) {
    results.push({
      title: links[i].title,
      url: links[i].url,
      snippet: snippets[i] ?? '',
    });
  }
  return results;
}

export class AllowlistedAgentRunner implements IAgentRunner {
  constructor(
    private readonly getSettings: () => AppSettings,
    private readonly secretStore: ISecretStore,
    private readonly getSecretsAvailability?: () => Promise<SecretAvailability>,
  ) {}

  async execute(
    proposal: AgentTaskProposal,
    workspaceDir: string,
    onProgress: (status: AgentTaskStatus) => void,
    signal: AbortSignal,
  ): Promise<AgentTaskStatus> {
    const targetPath = resolveSafeWorkspacePath(workspaceDir, proposal.targetFilename);
    const settings = this.getSettings();

    onProgress({
      id: proposal.id,
      title: proposal.title,
      status: 'running',
      detail: 'Preparing allowlisted agent workspace...',
      progress: 0.15,
    });

    if (signal.aborted) {
      return { id: proposal.id, title: proposal.title, status: 'cancelled', detail: 'Cancelled by user', progress: 0 };
    }

    let gatheredContext = '';
    if (proposal.kind === 'web_research' || proposal.kind === 'workspace_bundle' || proposal.kind === 'write_csv_table') {
      if (settings.privacyMode !== 'local_only') {
        onProgress({
          id: proposal.id,
          title: proposal.title,
          status: 'running',
          detail: 'Searching public web sources...',
          progress: 0.4,
        });
        try {
          const results = await fetchDuckDuckGoSnippets(proposal.queryOrSpec, signal);
          if (results.length > 0) {
            gatheredContext = results
              .map((r, i) => `${i + 1}. ${r.title}\n   URL: ${r.url}\n   Notes: ${r.snippet}`)
              .join('\n');
          }
        } catch {
          // Continue with LLM synthesis if web search fails
        }
      }
    }

    if (signal.aborted) {
      return { id: proposal.id, title: proposal.title, status: 'cancelled', detail: 'Cancelled by user', progress: 0 };
    }

    onProgress({
      id: proposal.id,
      title: proposal.title,
      status: 'running',
      detail: 'Synthesizing structured output...',
      progress: 0.7,
    });

    const content = await this.synthesizeContent(proposal, gatheredContext, signal);
    if (signal.aborted) {
      return { id: proposal.id, title: proposal.title, status: 'cancelled', detail: 'Cancelled by user', progress: 0 };
    }

    fs.writeFileSync(targetPath, content, 'utf8');

    const completed: AgentTaskStatus = {
      id: proposal.id,
      title: proposal.title,
      status: 'completed',
      detail: `Ready: ${path.basename(targetPath)}`,
      progress: 1,
      outputPath: targetPath,
      outputPreview: content.slice(0, 600),
    };
    onProgress(completed);
    return completed;
  }

  private async synthesizeContent(
    proposal: AgentTaskProposal,
    webContext: string,
    signal: AbortSignal,
  ): Promise<string> {
    const settings = this.getSettings();
    const isCsv = proposal.kind === 'write_csv_table' || proposal.targetFilename.toLowerCase().endsWith('.csv');
    const prompt = [
      `Create a complete, clean ${isCsv ? 'CSV table (valid RFC-4180 CSV with header row, no markdown fences)' : 'Markdown document'} for the task below.`,
      `Title: ${proposal.title}`,
      `Request: ${proposal.queryOrSpec}`,
      webContext ? `Web research notes:\n${webContext}` : 'No external web results fetched; generate structured content from verified context or clearly label template fields.',
    ].join('\n\n');

    // Use configured provider if available
    try {
      if (settings.visionProvider === 'openai' && settings.privacyMode !== 'local_only') {
        const key = await this.secretStore.getSecret('openai_api_key');
        if (key) {
          const resp = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
            signal,
            body: JSON.stringify({
              model: settings.openaiModel,
              messages: [{ role: 'user', content: prompt }],
            }),
          });
          if (resp.ok) {
            const data = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
            const text = data.choices?.[0]?.message?.content?.trim();
            if (text) return text;
          }
        }
      } else if (settings.visionProvider === 'anthropic' && settings.privacyMode !== 'local_only') {
        const key = await this.secretStore.getSecret('anthropic_api_key');
        if (key) {
          const resp = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
            signal,
            body: JSON.stringify({
              model: settings.anthropicModel,
              max_tokens: 1500,
              messages: [{ role: 'user', content: prompt }],
            }),
          });
          if (resp.ok) {
            const data = (await resp.json()) as { content?: Array<{ text?: string }> };
            const text = data.content?.map((c) => c.text ?? '').join('').trim();
            if (text) return text;
          }
        }
      } else if (settings.visionProvider === 'gemini' && settings.privacyMode !== 'local_only') {
        const key = await this.secretStore.getSecret('gemini_api_key');
        if (key) {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(settings.geminiModel)}:generateContent?key=${encodeURIComponent(key)}`;
          const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal,
            body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }] }),
          });
          if (resp.ok) {
            const data = (await resp.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
            const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim();
            if (text) return text;
          }
        }
      } else if (settings.visionProvider === 'ollama') {
        const resp = await fetch(`${settings.ollamaBaseUrl}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({ model: settings.ollamaModel, prompt, stream: false }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as { response?: string };
          if (data.response?.trim()) return data.response.trim();
        }
      }
    } catch {
      // Fall back to deterministic local output when model call is unconfigured
    }

    if (this.getSecretsAvailability) {
      await this.getSecretsAvailability();
    }

    if (isCsv) {
      const rows = ['Title,Source,Notes'];
      if (webContext) {
        const blocks = webContext.split(/\n(?=\d+\.\s)/);
        for (const b of blocks) {
          const lines = b.split('\n');
          const title = (lines[0] ?? '').replace(/^\d+\.\s*/, '').replace(/"/g, '""');
          const url = (lines[1] ?? '').replace(/^\s*URL:\s*/, '').replace(/"/g, '""');
          const notes = (lines[2] ?? '').replace(/^\s*Notes:\s*/, '').replace(/"/g, '""');
          rows.push(`"${title}","${url}","${notes}"`);
        }
      } else {
        rows.push(`"${proposal.title.replace(/"/g, '""')}","local-agent","${proposal.queryOrSpec.replace(/"/g, '""')}"`);
      }
      return rows.join('\n');
    }

    return [
      `# ${proposal.title}`,
      '',
      `Generated by Clicky Companion Agent on ${new Date().toISOString()}`,
      '',
      '## Request',
      proposal.queryOrSpec,
      '',
      '## Findings',
      webContext || '_No external search results available in current mode._',
    ].join('\n');
  }
}
