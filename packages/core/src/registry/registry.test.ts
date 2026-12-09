import { describe, expect, it } from 'vitest';
import { formatHumanId } from '../ids/human-id';
import { activePurposes, allowsPurpose, consentStatusOf } from './consent';
import { parseCsv, toCsv } from './csv';
import { facilityIndex, type ConditionScores } from './facility-index';
import { formatQrPayload, journeyPath, parseQrPayload } from './qr';

const SCORES: ConditionScores = { good: 1, fair: 0.6, poor: 0.3, unavailable: 0 };
const ATHLETICS = [
  { facilityTypeCode: 'athletics_track', weight: 0.35, minCount: 1 },
  { facilityTypeCode: 'jump_pit', weight: 0.15, minCount: 1 },
  { facilityTypeCode: 'throwing_circle', weight: 0.1, minCount: 1 },
  { facilityTypeCode: 'gym', weight: 0.2, minCount: 1 },
  { facilityTypeCode: 'timing_gates', weight: 0.1, minCount: 2 },
  { facilityTypeCode: 'medical_room', weight: 0.1, minCount: 1 },
];

describe('Facility Index (PRD 15.9)', () => {
  it('is 100 with every requirement met in good condition', () => {
    const inv = ATHLETICS.map((r) => ({
      facilityTypeCode: r.facilityTypeCode,
      count: r.minCount,
      condition: 'good' as const,
    }));
    expect(facilityIndex(inv, ATHLETICS, SCORES)).toMatchObject({ index: 100, missing: [] });
  });

  it('weighs condition and shortfall, and lists what is missing', () => {
    const r = facilityIndex(
      [
        { facilityTypeCode: 'athletics_track', count: 1, condition: 'fair' }, // 0.35 × 0.6
        { facilityTypeCode: 'gym', count: 1, condition: 'good' }, // 0.2 × 1
        { facilityTypeCode: 'timing_gates', count: 1, condition: 'good' }, // 0.1 × ½ (needs 2)
        { facilityTypeCode: 'medical_room', count: 1, condition: 'unavailable' }, // not usable
        { facilityTypeCode: 'swimming_pool', count: 1, condition: 'good' }, // not required: ignored
      ],
      ATHLETICS,
      SCORES,
    );
    expect(r.index).toBe(Math.round(100 * (0.35 * 0.6 + 0.2 + 0.05)));
    expect(r.missing).toEqual(['jump_pit', 'throwing_circle', 'medical_room']);
  });

  it('averages condition over units of the same type', () => {
    const r = facilityIndex(
      [
        { facilityTypeCode: 'gym', count: 1, condition: 'good' },
        { facilityTypeCode: 'gym', count: 1, condition: 'poor' },
      ],
      [{ facilityTypeCode: 'gym', weight: 1, minCount: 2 }],
      SCORES,
    );
    expect(r.index).toBe(65);
  });

  it('is null for a sport with no requirements', () => {
    expect(facilityIndex([], [], SCORES).index).toBeNull();
  });
});

describe('QR payload', () => {
  const id = formatHumanId('athlete', 254, 2026);
  it('reads linked athlete and coach cards while preserving the original signed payload', () => {
    for (const kind of ['athlete', 'coach'] as const) {
      const humanId = formatHumanId(kind, 34, 2026),
        token = formatQrPayload(humanId, 'abcDEF123_-x');
      for (const entry of ['', '/#']) {
        expect(parseQrPayload('https://sports.example' + entry + journeyPath(token))).toEqual(parseQrPayload(token));
      }
    }
    expect(parseQrPayload('https://sports.example/journey/%zz')).toBeNull();
    expect(parseQrPayload('https://sports.example/#/journey/%zz')).toBeNull();
    expect(parseQrPayload('https://sports.example/#//outside.example')).toBeNull();
  });
  it('round-trips and rejects a wrong check digit or foreign text', () => {
    expect(parseQrPayload(formatQrPayload(id, 'abcDEF123_-x'))).toEqual({ humanId: id, sig: 'abcDEF123_-x' });
    const wrong = id.slice(0, -1) + String((Number(id.at(-1)) + 1) % 10);
    expect(parseQrPayload(formatQrPayload(wrong, 'abcDEF123_-x'))).toBeNull();
    expect(parseQrPayload('https://example.com')).toBeNull();
  });
});

describe('consent', () => {
  const at = (d: string) => new Date(`${d}T00:00:00Z`);
  it('uses the latest record less withdrawn purposes, and derives the status', () => {
    const records = [
      { purposes: ['development_monitoring' as const], withdrawnPurposes: [], givenAt: at('2025-01-01') },
      {
        purposes: [
          'development_monitoring' as const,
          'video' as const,
          'external_sharing' as const,
          'guardian_messages' as const,
        ],
        withdrawnPurposes: [],
        givenAt: at('2026-01-01'),
      },
    ];
    expect(consentStatusOf(activePurposes(records), true)).toBe('full');
    records[1]!.withdrawnPurposes = ['video'] as never[];
    expect(activePurposes(records)).not.toContain('video');
    expect(consentStatusOf(activePurposes(records), true)).toBe('core');
    records[1]!.withdrawnPurposes = ['development_monitoring'] as never[];
    expect(consentStatusOf(activePurposes(records), true)).toBe('withdrawn');
    expect(consentStatusOf(activePurposes([]), false)).toBe('none');
  });
});

describe('purpose check on devices', () => {
  it('allows monitoring only when development_monitoring is in force', () => {
    expect(allowsPurpose(['development_monitoring', 'video'])).toBe(true);
    expect(allowsPurpose(['video'])).toBe(false);
    expect(allowsPurpose([])).toBe(false);
    expect(allowsPurpose(undefined)).toBe(false);
    expect(allowsPurpose(['development_monitoring'], 'video')).toBe(false);
  });
});

describe('CSV', () => {
  it('parses quotes, doubled quotes, CRLF, a BOM and Devanagari, and skips blank lines', () => {
    const text = '﻿name_en,name_hi,notes\r\n"Yadav, Pooja",पूजा यादव,"said ""hi"""\r\n\r\nRam,,\n';
    expect(parseCsv(text)).toEqual([
      ['name_en', 'name_hi', 'notes'],
      ['Yadav, Pooja', 'पूजा यादव', 'said "hi"'],
      ['Ram', '', ''],
    ]);
  });

  it('writes what it reads', () => {
    const rows = [
      ['a', 'b,c', 'say "x"'],
      ['line\nbreak', 'राम', ''],
    ];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});
