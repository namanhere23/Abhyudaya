import { translate, type Lang } from '@khel/i18n';
import { createPdf } from '../../lib/pdf';
import type { CandidateSnapshot } from './selections';

export interface EvidencePack {
  selection: {
    name: string;
    nameHi: string | null;
    sportName: string;
    sportNameHi: string;
    ageMin: number;
    ageMax: number;
  };
  candidate: {
    maskedCode: string;
    name: string | null;
    nameHi: string | null;
    snapshot: CandidateSnapshot;
    trialScores: Record<string, number>;
    decision: string | null;
    decisionReason: string | null;
  };
  testNames: Record<string, { en: string; hi: string }>;
  weights: Record<string, number>;
  generatedOn: string;
}

/**
 * A candidate's bilingual evidence pack (FR-TAL-04): the signal and its interval, what it is made of, the
 * context reviewers weigh (relative age, maturity, training age), test percentiles, verified competition
 * performance and trial results. Masked unless the caller unmasked the selection.
 */
export function evidencePackPdf(pack: EvidencePack): Promise<Buffer> {
  const { doc, write, finish } = createPdf({ title: `Evidence pack ${pack.candidate.maskedCode}` });
  const both = (key: string, params: Record<string, string | number> = {}) =>
    `${translate('en', key, params)} · ${translate('hi', key, params)}`;
  const label = (key: string, value: string) => write(`${both(key)}: ${value}`);
  const dash = (v: number | null | undefined, d = 1) => (v === null || v === undefined ? '—' : v.toFixed(d));

  const { selection: sel, candidate: c } = pack;
  const sn = c.snapshot;
  write(both('talent.pdf.title'), { size: 16, bold: true, gap: 0.2 });
  write(`${sel.name}${sel.nameHi ? ` · ${sel.nameHi}` : ''}`, { size: 12, gap: 0.1 });
  write(`${sel.sportName} · ${sel.sportNameHi} · ${sel.ageMin}–${sel.ageMax}`, {
    color: '#555555',
    gap: 0.8,
  });

  write(c.name ? `${c.name}${c.nameHi ? ` · ${c.nameHi}` : ''} (${c.maskedCode})` : c.maskedCode, {
    size: 14,
    bold: true,
  });
  label('talent.pdf.age', `${sn.age} · ${sn.sex}`);
  label('talent.pdf.district', sn.districtName ?? '—');
  label('talent.pdf.relativeAge', `Q${sn.relativeAgeQuarter}`);
  label(
    'talent.pdf.maturity',
    sn.maturityCategory
      ? `${translate('en', `analytics.maturity.${sn.maturityCategory}`)} · ${translate('hi', `analytics.maturity.${sn.maturityCategory}`)}`
      : '—',
  );
  label('talent.pdf.trainingAge', dash(sn.trainingAgeYears));
  doc.moveDown(0.5);

  write(both('talent.pdf.signal'), { size: 12, bold: true });
  write(`${dash(sn.signal)}  (${both('talent.pdf.interval')}: ${dash(sn.lower)} – ${dash(sn.upper)})`, {
    size: 12,
  });
  for (const k of ['performance', 'progress', 'competition'])
    label(`talent.component.${k}`, `${dash(sn.components[k])} × ${pack.weights[k] ?? 0}`);
  if (sn.flags.length)
    label(
      'talent.pdf.flags',
      sn.flags
        .map((f) => `${translate('en', `talent.flag.${f}`)} / ${translate('hi', `talent.flag.${f}`)}`)
        .join(', '),
    );
  doc.moveDown(0.5);

  write(both('talent.pdf.tests'), { size: 12, bold: true });
  const tests = Object.entries(sn.tests);
  if (!tests.length) write('—');
  for (const [code, p] of tests) {
    const n = pack.testNames[code];
    write(`${n ? `${n.en} · ${n.hi}` : code}: P${p.toFixed(0)}`);
  }
  label(
    'talent.pdf.competition',
    sn.bestCompetitionPercentile === null ? '—' : `P${sn.bestCompetitionPercentile.toFixed(0)}`,
  );
  doc.moveDown(0.5);

  const trial = Object.entries(c.trialScores);
  if (trial.length) {
    write(both('talent.pdf.trial'), { size: 12, bold: true });
    for (const [k, v] of trial) write(`${pack.testNames[k]?.en ?? k}: ${v}`);
    doc.moveDown(0.5);
  }
  if (c.decision) {
    write(both('talent.pdf.decision'), { size: 12, bold: true });
    write(
      `${translate('en', `talent.decision.${c.decision}`)} · ${translate('hi', `talent.decision.${c.decision}`)}`,
    );
    if (c.decisionReason) write(c.decisionReason);
    doc.moveDown(0.5);
  }
  doc.moveDown(1);
  write(translate('en', 'talent.pdf.caution'), { size: 8, color: '#555555', gap: 0.1 });
  write(translate('hi', 'talent.pdf.caution'), { size: 8, color: '#555555', gap: 0.1 });
  write(`${both('talent.pdf.generated')}: ${pack.generatedOn}`, { size: 8, color: '#555555' });
  return finish();
}

export type { Lang };
