import { useEffect, useRef } from 'react';

function getMicrophoneErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return 'Microphone access was denied. Allow microphone access for Clicky in Windows Settings > Privacy & security > Microphone, then try again.';
    }
    if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
      return 'No microphone was found. Connect a microphone and try again.';
    }
    if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
      return 'The microphone is unavailable or in use by another app. Check your audio device and try again.';
    }
  }
  return 'Could not start microphone capture. Check Windows microphone settings and try again.';
}

function encodeWav16kMono(chunks: Float32Array[], sourceSampleRate: number): Uint8Array {
  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }

  const targetRate = 16000;
  let resampled: Float32Array;
  if (sourceSampleRate === targetRate) {
    resampled = merged;
  } else {
    const ratio = sourceSampleRate / targetRate;
    const outLen = Math.max(1, Math.round(merged.length / ratio));
    resampled = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const idx = Math.min(merged.length - 1, Math.floor(i * ratio));
      resampled[i] = merged[idx];
    }
  }

  const pcmBytes = resampled.length * 2;
  const buffer = new ArrayBuffer(44 + pcmBytes);
  const view = new DataView(buffer);

  const writeAscii = (pos: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(pos + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM header size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, pcmBytes, true);

  let writePos = 44;
  for (let i = 0; i < resampled.length; i++) {
    const clamped = Math.max(-1, Math.min(1, resampled[i]));
    view.setInt16(writePos, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    writePos += 2;
  }

  // Zero out working float arrays
  merged.fill(0);
  resampled.fill(0);
  return new Uint8Array(buffer);
}

/**
 * Hidden background audio worker.
 * Idle by default: acquires microphone ONLY during active push-to-talk sessions and releases tracks immediately.
 */
export function AudioWorker() {
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const sessionIdRef = useRef<string | null>(null);
  const startedAtRef = useRef<number>(0);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const api = window.clickyApi;
    if (!api) return;

    const cleanupMic = () => {
      if (processorRef.current) {
        processorRef.current.disconnect();
        processorRef.current.onaudioprocess = null;
        processorRef.current = null;
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
        streamRef.current = null;
      }
    };

    const startMic = async (sessionId: string) => {
      cleanupMic();
      sessionIdRef.current = sessionId;
      chunksRef.current = [];
      startedAtRef.current = Date.now();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
        });
        if (sessionIdRef.current !== sessionId) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const ctx = new AudioContext();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const processor = ctx.createScriptProcessor(2048, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (ev) => {
          if (sessionIdRef.current !== sessionId) return;
          const input = ev.inputBuffer.getChannelData(0);
          chunksRef.current.push(new Float32Array(input));
          let sum = 0;
          for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
          const rms = Math.sqrt(sum / input.length);
          api.sendAudioLevel(Math.min(1, rms * 6));
        };

        source.connect(processor);
        processor.connect(ctx.destination);
      } catch (error) {
        cleanupMic();
        api.sendAudioCaptureError(sessionId, getMicrophoneErrorMessage(error));
      }
    };

    const stopMic = (sessionId: string, sendAudio: boolean) => {
      const sampleRate = audioCtxRef.current?.sampleRate ?? 48000;
      const chunks = chunksRef.current;
      const durationMs = Math.max(0, Date.now() - startedAtRef.current);
      chunksRef.current = [];
      if (sessionIdRef.current === sessionId) {
        sessionIdRef.current = null;
      }
      cleanupMic();
      api.sendAudioLevel(0);

      if (sendAudio && chunks.length > 0) {
        const wav = encodeWav16kMono(chunks, sampleRate);
        api.sendCapturedAudio(sessionId, wav, 'audio/wav', durationMs);
        wav.fill(0);
      } else if (sendAudio) {
        api.sendAudioCaptureError(
          sessionId,
          'No audio was captured. Hold the shortcut while speaking, then release it to send.',
        );
      }
    };

    const unsubCmd = api.onAudioCommand((cmd) => {
      if (cmd.action === 'start') {
        void startMic(cmd.sessionId);
      } else if (cmd.action === 'stop') {
        stopMic(cmd.sessionId, true);
      } else {
        stopMic(cmd.sessionId, false);
      }
    });

    const unsubPlay = api.onPlayTtsAudio(({ audioBase64, mimeType }) => {
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
      const el = new Audio(`data:${mimeType};base64,${audioBase64}`);
      audioElRef.current = el;
      el.onended = () => {
        audioElRef.current = null;
        api.notifyTtsPlaybackDone();
      };
      el.onerror = () => {
        audioElRef.current = null;
        api.notifyTtsPlaybackDone();
      };
      void el.play().catch(() => {
        audioElRef.current = null;
        api.notifyTtsPlaybackDone();
      });
    });

    const unsubStop = api.onStopTtsAudio(() => {
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
    });

    return () => {
      unsubCmd();
      unsubPlay();
      unsubStop();
      cleanupMic();
    };
  }, []);

  return <div style={{ fontSize: 11, color: '#64748b', padding: 8 }}>Clicky Audio Worker</div>;
}
