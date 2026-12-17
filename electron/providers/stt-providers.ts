import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { AudioBufferInput, ITranscriptionProvider } from './interfaces';

const execFileAsync = promisify(execFile);
const WHISPER_CLI_TIMEOUT_MS = 25000;
const WHISPER_PYTHON_TIMEOUT_MS = 180000;

function getErrorDetails(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const stderr = 'stderr' in error && typeof error.stderr === 'string' ? error.stderr.trim() : '';
  return stderr ? `${error.message}: ${stderr}` : error.message;
}

export class LocalWhisperProvider implements ITranscriptionProvider {
  readonly id = 'local_whisper';
  readonly isLocal = true;

  constructor(
    private readonly commandPath: string,
    private readonly modelName: string,
  ) {}

  async transcribe(audio: AudioBufferInput, signal: AbortSignal): Promise<string> {
    if (signal.aborted) throw new Error('Transcription cancelled');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clicky-stt-'));
    const ext = audio.mimeType === 'audio/wav' ? 'wav' : 'webm';
    const audioFile = path.join(tmpDir, `input.${ext}`);
    try {
      fs.writeFileSync(audioFile, audio.wavBytes);

      // Try configured whisper CLI or Python faster-whisper inline fallback
      try {
        const { stdout } = await execFileAsync(
          this.commandPath,
          [audioFile, '--model', this.modelName, '--output_format', 'txt', '--output_dir', tmpDir],
          { signal, windowsHide: true, timeout: WHISPER_CLI_TIMEOUT_MS },
        );
        const txtPath = path.join(tmpDir, 'input.txt');
        if (fs.existsSync(txtPath)) {
          return fs.readFileSync(txtPath, 'utf8').trim();
        }
        return stdout.trim();
      } catch (cliErr) {
        // Fallback: check Python faster_whisper / whisper module if installed
        const pyScript = [
          'import sys',
          'try:',
          '  from faster_whisper import WhisperModel',
          `  model = WhisperModel(${JSON.stringify(this.modelName)}, device="cpu", compute_type="int8")`,
          '  segments, _ = model.transcribe(sys.argv[1])',
          '  print(" ".join(s.text.strip() for s in segments).strip())',
          'except Exception as e:',
          '  sys.stderr.write(str(e))',
          '  sys.exit(2)',
        ].join('\n');
        try {
          const { stdout } = await execFileAsync('python', ['-c', pyScript, audioFile], {
            signal,
            windowsHide: true,
            timeout: WHISPER_PYTHON_TIMEOUT_MS,
          });
          return stdout.trim();
        } catch (pythonErr) {
          throw new Error(
            `Local Whisper unavailable. CLI error: ${getErrorDetails(cliErr)}. faster-whisper error: ${getErrorDetails(pythonErr)}. Install faster-whisper with a compatible PyAV version or type in the prompt box.`,
          );
        }
      }
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup failure
      }
    }
  }
}

export class OpenAiWhisperProvider implements ITranscriptionProvider {
  readonly id = 'openai_whisper';
  readonly isLocal = false;

  constructor(private readonly apiKey: string) {}

  async transcribe(audio: AudioBufferInput, signal: AbortSignal): Promise<string> {
    if (!this.apiKey) throw new Error('OpenAI API key is required for OpenAI Whisper STT.');
    const form = new FormData();
    const ext = audio.mimeType === 'audio/wav' ? 'wav' : 'webm';
    const blob = new Blob([Buffer.from(audio.wavBytes)], { type: audio.mimeType });
    form.append('file', blob, `audio.${ext}`);
    form.append('model', 'whisper-1');

    const resp = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}` },
      body: form,
      signal,
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`OpenAI Whisper HTTP ${resp.status}: ${errText.slice(0, 160)}`);
    }
    const data = (await resp.json()) as { text?: string };
    return (data.text ?? '').trim();
  }
}

export class AssemblyAiSttProvider implements ITranscriptionProvider {
  readonly id = 'assemblyai';
  readonly isLocal = false;

  constructor(private readonly apiKey: string) {}

  async transcribe(audio: AudioBufferInput, signal: AbortSignal): Promise<string> {
    if (!this.apiKey) throw new Error('AssemblyAI API key is required for AssemblyAI STT.');

    const uploadResp = await fetch('https://api.assemblyai.com/v2/upload', {
      method: 'POST',
      headers: {
        authorization: this.apiKey,
        'content-type': 'application/octet-stream',
      },
      body: Buffer.from(audio.wavBytes),
      signal,
    });
    if (!uploadResp.ok) {
      throw new Error(`AssemblyAI upload failed: HTTP ${uploadResp.status}`);
    }
    const uploadJson = (await uploadResp.json()) as { upload_url?: string };
    if (!uploadJson.upload_url) {
      throw new Error('AssemblyAI upload response missing upload_url');
    }

    const createResp = await fetch('https://api.assemblyai.com/v2/transcript', {
      method: 'POST',
      headers: {
        authorization: this.apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ audio_url: uploadJson.upload_url }),
      signal,
    });
    if (!createResp.ok) {
      throw new Error(`AssemblyAI transcript request failed: HTTP ${createResp.status}`);
    }
    const created = (await createResp.json()) as { id: string };

    const deadline = Date.now() + 25000;
    while (Date.now() < deadline) {
      if (signal.aborted) throw new Error('Transcription cancelled');
      await new Promise((r) => setTimeout(r, 700));
      const pollResp = await fetch(`https://api.assemblyai.com/v2/transcript/${created.id}`, {
        headers: { authorization: this.apiKey },
        signal,
      });
      if (!pollResp.ok) continue;
      const status = (await pollResp.json()) as { status: string; text?: string; error?: string };
      if (status.status === 'completed') {
        return (status.text ?? '').trim();
      }
      if (status.status === 'error') {
        throw new Error(`AssemblyAI error: ${status.error ?? 'unknown'}`);
      }
    }
    throw new Error('AssemblyAI transcription timed out.');
  }
}
