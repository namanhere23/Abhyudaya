import { SESSION_AUDIO_RATE, SESSION_CLIP_SECONDS } from '@khel/core';
import { fileToBase64 } from '../registry/shared';

export type TranscribeClip = (
  audio: string,
  locale: string,
  signal: AbortSignal,
) => Promise<{ transcript: string }>;
export type SpeechWorkerRequest =
  { type: 'prepare' } | { type: 'transcribe'; samples: Float32Array; locale: string };
export type SpeechWorkerReply =
  { type: 'ready' } | { type: 'text'; transcript: string } | { type: 'error'; key: string };

export type DevicePhase = 'loadingModel' | 'starting' | 'recording' | 'transcribing';
export const CLIP_SECONDS = SESSION_CLIP_SECONDS;
const SAMPLE_RATE = SESSION_AUDIO_RATE;

export function canRecordClip() {
  return (
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof OfflineAudioContext !== 'undefined'
  );
}
export function canDictateOnDevice() {
  return canRecordClip() && typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined';
}

function wavClip(samples: Float32Array) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const ascii = (offset: number, value: string) => bytes.set(new TextEncoder().encode(value), offset);
  ascii(0, 'RIFF');
  view.setUint32(4, buffer.byteLength - 8, true);
  ascii(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, buffer.byteLength - 44, true);
  samples.forEach((sample, i) =>
    view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, sample)) * 32767), true),
  );
  return new Blob([buffer], { type: 'audio/wav' });
}

/** Owns one model worker for the open form and one short-lived microphone stream per clip. */
export class SessionRecorder {
  private worker?: Worker;
  private request = new AbortController();
  private recorder: MediaRecorder | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;

  constructor(
    private events: {
      phase: (phase: DevicePhase) => void;
      reply: (message: SpeechWorkerReply) => void;
    },
    private remote?: TranscribeClip,
  ) {
    if (remote) return;
    this.worker = new Worker(new URL('./session-speech.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }: MessageEvent<SpeechWorkerReply>) => {
      if (!this.disposed) events.reply(data);
    };
    this.worker.onerror = (event) => {
      event.preventDefault();
      if (!this.disposed) events.reply({ type: 'error', key: 'training.voice.setupFailed' });
    };
    this.worker.postMessage({ type: 'prepare' } satisfies SpeechWorkerRequest);
  }

  async record(locale: string) {
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      if (this.disposed) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const recorder = new MediaRecorder(stream);
      this.recorder = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = ({ data }) => {
        if (data.size) chunks.push(data);
      };
      recorder.onerror = () => {
        recorder.onstop = null;
        this.stop();
        this.releaseMicrophone();
        this.events.reply({ type: 'error', key: 'training.voice.captureFailed' });
      };
      recorder.onstop = () => {
        this.releaseMicrophone();
        if (!this.disposed) void this.transcribe(new Blob(chunks, { type: recorder.mimeType }), locale);
      };
      recorder.start();
      this.timer = setTimeout(() => this.stop(), CLIP_SECONDS * 1000);
      this.events.phase('recording');
    } catch (err) {
      stream?.getTracks().forEach((track) => track.stop());
      this.releaseMicrophone();
      if (this.disposed) return;
      const name = err && typeof err === 'object' && 'name' in err ? err.name : '';
      const key =
        name === 'NotAllowedError'
          ? 'training.voice.permission'
          : name === 'NotFoundError'
            ? 'training.voice.noMic'
            : 'training.voice.captureFailed';
      this.events.reply({ type: 'error', key });
    }
  }

  stop() {
    if (this.recorder?.state === 'recording') this.recorder.stop();
  }

  private releaseMicrophone() {
    clearTimeout(this.timer);
    this.recorder?.stream.getTracks().forEach((track) => track.stop());
    this.recorder = null;
  }

  private async transcribe(clip: Blob, locale: string) {
    this.events.phase('transcribing');
    try {
      if (!clip.size) {
        this.events.reply({ type: 'text', transcript: '' });
        return;
      }
      const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
      const audio = await context.decodeAudioData(await clip.arrayBuffer());
      if (this.disposed) return;
      const samples = audio.getChannelData(0).slice(0, SAMPLE_RATE * CLIP_SECONDS);
      if (!samples.some((sample) => Math.abs(sample) > 0.0001)) {
        this.events.reply({ type: 'text', transcript: '' });
        return;
      }
      if (this.remote) {
        const audio = await fileToBase64(wavClip(samples));
        if (this.disposed) return;
        const { transcript } = await this.remote(audio, locale, this.request.signal);
        if (!this.disposed) this.events.reply({ type: 'text', transcript });
      } else
        this.worker!.postMessage({ type: 'transcribe', samples, locale } satisfies SpeechWorkerRequest, [
          samples.buffer,
        ]);
    } catch {
      if (!this.disposed)
        this.events.reply({
          type: 'error',
          key: this.remote ? 'training.voice.metaFailed' : 'training.voice.captureFailed',
        });
    }
  }

  dispose() {
    this.disposed = true;
    if (this.recorder) {
      this.recorder.onstop = null;
      this.recorder.onerror = null;
      this.recorder.ondataavailable = null;
      this.stop();
    }
    this.releaseMicrophone();
    this.request.abort();
    this.worker?.terminate();
  }
}
