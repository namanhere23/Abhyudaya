export type SpeechWorkerRequest =
  { type: 'prepare' } | { type: 'transcribe'; samples: Float32Array; locale: string };
export type SpeechWorkerReply =
  { type: 'ready' } | { type: 'text'; transcript: string } | { type: 'error'; key: string };

export type DevicePhase = 'loadingModel' | 'starting' | 'recording' | 'transcribing';
export const CLIP_SECONDS = 30;
const SAMPLE_RATE = 16_000;

export function canDictateOnDevice() {
  return (
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof OfflineAudioContext !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof WebAssembly !== 'undefined'
  );
}

/** Owns one model worker for the open form and one short-lived microphone stream per clip. */
export class DeviceDictation {
  private worker: Worker;
  private recorder: MediaRecorder | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;

  constructor(
    private events: {
      phase: (phase: DevicePhase) => void;
      reply: (message: SpeechWorkerReply) => void;
    },
  ) {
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
      this.worker.postMessage({ type: 'transcribe', samples, locale } satisfies SpeechWorkerRequest, [
        samples.buffer,
      ]);
    } catch {
      if (!this.disposed) this.events.reply({ type: 'error', key: 'training.voice.captureFailed' });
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
    this.worker.terminate();
  }
}
