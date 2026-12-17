import { spawn } from 'node:child_process';
import { ITtsProvider, TtsSpeechResult } from './interfaces';

export class WindowsSapiTtsProvider implements ITtsProvider {
  readonly id = 'windows_sapi';
  readonly isLocal = true;

  constructor(
    private readonly voiceName: string,
    private readonly rate: number,
  ) {}

  speak(text: string, signal: AbortSignal): Promise<TtsSpeechResult> {
    if (!text.trim() || signal.aborted) {
      return Promise.resolve({ handledNatively: true });
    }
    if (process.platform !== 'win32') {
      return Promise.resolve({ handledNatively: true });
    }

    return new Promise((resolve, reject) => {
      const b64Text = Buffer.from(text, 'utf8').toString('base64');
      const script = [
        'Add-Type -AssemblyName System.Speech',
        '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
        `if ($env:CLICKY_TTS_VOICE) { try { $s.SelectVoice($env:CLICKY_TTS_VOICE) } catch {} }`,
        `$s.Rate = [int]$env:CLICKY_TTS_RATE`,
        '$msg = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:CLICKY_TTS_B64))',
        '$s.Speak($msg)',
        '$s.Dispose()',
      ].join('; ');

      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
        env: {
          ...process.env,
          CLICKY_TTS_B64: b64Text,
          CLICKY_TTS_VOICE: this.voiceName,
          CLICKY_TTS_RATE: String(Math.min(10, Math.max(-10, this.rate))),
        },
        windowsHide: true,
      });

      const onAbort = () => {
        try {
          child.kill();
        } catch {
          // ignore
        }
        resolve({ handledNatively: true });
      };

      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });

      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // ignore
        }
        signal.removeEventListener('abort', onAbort);
        reject(new Error('Windows SAPI TTS timed out'));
      }, 30000);

      child.on('exit', (code) => {
        clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
        if (signal.aborted || code === 0) {
          resolve({ handledNatively: true });
        } else {
          reject(new Error(`Windows SAPI exited with code ${code}`));
        }
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
        reject(err);
      });
    });
  }
}

export class ElevenLabsTtsProvider implements ITtsProvider {
  readonly id = 'elevenlabs';
  readonly isLocal = false;

  constructor(
    private readonly apiKey: string,
    private readonly voiceId: string,
  ) {}

  async speak(text: string, signal: AbortSignal): Promise<TtsSpeechResult> {
    if (!this.apiKey) throw new Error('ElevenLabs API key is not configured.');
    const resp = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(this.voiceId)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'xi-api-key': this.apiKey,
        },
        signal,
        body: JSON.stringify({
          text,
          model_id: 'eleven_flash_v2_5',
        }),
      },
    );
    if (!resp.ok) {
      throw new Error(`ElevenLabs HTTP ${resp.status}`);
    }
    const arr = new Uint8Array(await resp.arrayBuffer());
    return {
      handledNatively: false,
      audioBase64: Buffer.from(arr).toString('base64'),
      mimeType: 'audio/mpeg',
    };
  }
}

export class OpenAiTtsProvider implements ITtsProvider {
  readonly id = 'openai_tts';
  readonly isLocal = false;

  constructor(private readonly apiKey: string) {}

  async speak(text: string, signal: AbortSignal): Promise<TtsSpeechResult> {
    if (!this.apiKey) throw new Error('OpenAI API key is not configured for OpenAI TTS.');
    const resp = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      signal,
      body: JSON.stringify({
        model: 'gpt-4o-mini-tts',
        voice: 'alloy',
        input: text,
      }),
    });
    if (!resp.ok) {
      throw new Error(`OpenAI TTS HTTP ${resp.status}`);
    }
    const arr = new Uint8Array(await resp.arrayBuffer());
    return {
      handledNatively: false,
      audioBase64: Buffer.from(arr).toString('base64'),
      mimeType: 'audio/mpeg',
    };
  }
}

export class NoOpTtsProvider implements ITtsProvider {
  readonly id = 'none';
  readonly isLocal = true;

  async speak(): Promise<TtsSpeechResult> {
    return { handledNatively: true };
  }
}
