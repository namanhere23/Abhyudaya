import { describe, expect, it, vi } from 'vitest';
import { type VoiceVocabulary } from '@khel/core';
import { MetaSessionVoice } from './meta-voice';

const env = {
  META_API_KEY: 'synthetic',
  META_TRANSCRIPTION_MODEL: 'audio-test',
  META_COACHING_MODEL: 'text-test',
};
const roster = [
  { id: 'athlete-one', nameEn: 'Ravi Kumar' },
  { id: 'athlete-two', nameEn: 'Ravi Singh' },
  { id: 'athlete-three', nameEn: 'Asha Verma' },
];
const vocabulary: VoiceVocabulary = {
  sessionTypes: [['technical', 'Technical', 'तकनीकी']],
  absenceReasons: [],
  bodyAreas: [],
  rpeAnchors: [],
};
const transcript = 'Three quarters of an hour on technique. Everyone attended except Ravi.';
const extracted = {
  minutes: { value: 45, quote: 'Three quarters of an hour' },
  rpe: null,
  types: [{ value: 'technical', quote: 'on technique' }],
  allPresent: { value: true, quote: 'Everyone attended except Ravi' },
  presentCount: null,
  absentCount: null,
  athletes: [{ name: 'Ravi', quote: 'except Ravi', status: 'absent', reason: null, bodyArea: null }],
};
function provider(content: string) {
  return vi.fn<typeof fetch>(async () => Response.json({ choices: [{ message: { content } }] }));
}

describe('Meta session voice', () => {
  it('extracts structured fields and resolves names locally without disclosing the squad', async () => {
    const transport = provider(JSON.stringify(extracted));
    const draft = await new MetaSessionVoice(env, transport).draft(transcript, roster, vocabulary);
    expect(draft).toMatchObject({
      minutes: 45,
      typeTags: ['technical'],
      marks: [],
      ambiguous: [{ heard: 'Ravi', athleteIds: ['athlete-one', 'athlete-two'] }],
    });
    const body = String(transport.mock.calls[0]![1]!.body);
    expect(JSON.parse(body)).toMatchObject({ model: 'text-test' });
    expect(body).not.toContain('Asha Verma');
    expect(body).not.toContain('athlete-one');
  });
  it('rejects unsupported evidence and unknown configuration codes', async () => {
    for (const invalid of [
      { minutes: { value: 75, quote: '75 minutes' } },
      { types: [{ value: 'invented', quote: 'technique' }] },
    ]) {
      const meta = new MetaSessionVoice(env, provider(JSON.stringify({ ...extracted, ...invalid })));
      await expect(meta.draft(transcript, roster, vocabulary)).rejects.toThrow();
    }
  });
  it('keeps group attendance open when an exception cannot be matched to the squad', async () => {
    const detail = { ...extracted.athletes[0]!, name: 'Ravi Kumar', quote: 'except Ravi Kumar' };
    const source = transcript.replace('Ravi.', 'Ravi Kumar.');
    const meta = new MetaSessionVoice(env, provider(JSON.stringify({ ...extracted, athletes: [detail] })));
    const draft = await meta.draft(source, roster.slice(1), vocabulary);
    expect(draft).toMatchObject({
      allPresent: false,
      marks: [],
      ambiguous: [{ heard: 'Ravi Kumar', athleteIds: [] }],
    });
    const matched = await meta.draft(source, roster, vocabulary);
    expect(matched.marks).toEqual([
      { athleteId: 'athlete-one', status: 'absent', reason: null, heard: 'except Ravi Kumar' },
    ]);
  });
  it('rejects malformed audio before contacting Meta', async () => {
    const transport = provider('hello');
    await expect(
      new MetaSessionVoice(env, transport).transcribe(Buffer.alloc(72).toString('base64'), 'en-IN'),
    ).rejects.toMatchObject({ status: 400 });
    expect(transport).not.toHaveBeenCalled();
  });
});
