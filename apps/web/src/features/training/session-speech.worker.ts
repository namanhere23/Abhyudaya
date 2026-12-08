import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import type { SpeechWorkerRequest, SpeechWorkerReply } from './device-dictation';

// Only public model files are fetched. Microphone samples stay in this dedicated worker.
env.allowLocalModels = false;
if (env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = 1;
let recognizer: AutomaticSpeechRecognitionPipeline;
const reply = (message: SpeechWorkerReply) => self.postMessage(message);

self.onmessage = async ({ data }: MessageEvent<SpeechWorkerRequest>) => {
  try {
    if (data.type === 'prepare') {
      recognizer = await pipeline<'automatic-speech-recognition'>(
        'automatic-speech-recognition',
        'Xenova/whisper-tiny',
        {
          revision: '5332fcc35e32a33b86612b9a57a89be7906102b1',
          device: 'wasm',
          dtype: 'q8',
        },
      );
      reply({ type: 'ready' });
    } else {
      const output = await recognizer(data.samples, {
        language: data.locale === 'hi-IN' ? 'hindi' : 'english',
        task: 'transcribe',
        max_new_tokens: 160,
      });
      const transcript = (Array.isArray(output) ? output[0]?.text : output.text) ?? '';
      reply({ type: 'text', transcript: transcript.trim() });
    }
  } catch {
    reply({
      type: 'error',
      key: data.type === 'prepare' ? 'training.voice.setupFailed' : 'training.voice.captureFailed',
    });
  }
};
