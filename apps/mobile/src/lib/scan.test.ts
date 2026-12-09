import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { formatHumanId, formatQrPayload } from '@khel/core';
import { nodeSqlite } from '../test/node-sqlite';
import { OfflineStore } from '../offline/store';
import { athleteDetail } from '../offline/repos';
import { resolveScan } from './scan';

const ON_PHONE = formatHumanId('athlete', 123, 2026);
const ELSEWHERE = formatHumanId('athlete', 999, 2025);
let driver: ReturnType<typeof nodeSqlite>;
let store: OfflineStore;
const up = (entity: string, data: Record<string, unknown>, seq: number) => ({
  entity: entity as never,
  id: String(data.id),
  seq,
  op: 'upsert' as const,
  data: { version: 1, ...data },
});

beforeEach(async () => {
  driver = nodeSqlite();
  store = new OfflineStore(driver);
  await store.init();
  await store.applyPull(
    [
      up('institutions', { id: 'i1', name: 'Sports Hostel Lucknow' }, 1),
      up('squads', { id: 'q1', institutionId: 'i1', name: 'U-14 Athletics', active: true }, 2),
      up(
        'athletes',
        {
          id: 'a1',
          humanId: ON_PHONE,
          nameEn: 'Ravi',
          status: 'active',
          primaryInstitutionId: 'i1',
          consentPurposes: ['development_monitoring'],
        },
        3,
      ),
      up(
        'athletes',
        { id: 'a2', humanId: formatHumanId('athlete', 124, 2026), nameEn: 'Old', status: 'merged' },
        4,
      ),
      up('enrolments', { id: 'e1', athleteId: 'a1', squadId: 'q1', status: 'active' }, 5),
      up('attendance', { id: 'm1', sessionId: 's1', athleteId: 'a1', status: 'present' }, 6),
      up('attendance', { id: 'm2', sessionId: 's2', athleteId: 'a1', status: 'absent' }, 7),
    ],
    '7',
    false,
  );
});
afterEach(() => driver.close());

describe('scanning an ID card', () => {
  it('finds an athlete on the phone from a card or a typed ID, without a network', async () => {
    expect(await resolveScan(store, formatQrPayload(ON_PHONE, 'abcdefgh1234'))).toEqual({
      kind: 'found',
      athleteId: 'a1',
      humanId: ON_PHONE,
    });
    expect(
      await resolveScan(
        store,
        'https://sports.example/#/journey/' + encodeURIComponent(formatQrPayload(ON_PHONE, 'abcdefgh1234')),
      ),
    ).toMatchObject({ kind: 'found', athleteId: 'a1' });
    expect(await resolveScan(store, ` ${ON_PHONE.toLowerCase()} `)).toMatchObject({
      kind: 'found',
      athleteId: 'a1',
    });
  });

  it('tells apart someone not on this phone from a card that is not ours', async () => {
    expect(await resolveScan(store, formatQrPayload(ELSEWHERE, 'abcdefgh1234'))).toEqual({
      kind: 'notOnPhone',
      humanId: ELSEWHERE,
    });
    expect(await resolveScan(store, 'https://example.com')).toEqual({ kind: 'invalid' });
    expect(
      await resolveScan(
        store,
        ON_PHONE.replace(/\d$/, (d) => String((Number(d) + 1) % 10)),
      ),
    ).toEqual({ kind: 'invalid' });
    expect(await resolveScan(store, formatHumanId('coach', 5, 2026))).toEqual({ kind: 'invalid' });
    expect(await resolveScan(store, formatHumanId('athlete', 124, 2026))).toMatchObject({
      kind: 'notOnPhone',
    });
  });

  it('builds the profile from what is stored on the phone', async () => {
    const d = await athleteDetail(store, 'a1');
    expect(d).toMatchObject({
      institutionName: 'Sports Hostel Lucknow',
      squads: [{ id: 'q1', name: 'U-14 Athletics' }],
      attendance: { present: 1, marked: 2 },
    });
    expect(await athleteDetail(store, 'a2')).toBeNull();
  });
});
