import { sql } from 'drizzle-orm';
import type { Harness } from '../../test/harness';

/** An institution head's token with one of their institution's squads (and its sport). */
export async function institutionHead(h: Harness, skip: string[] = []) {
  const rows = (
    (await h.handle.db.execute(sql`
      select p.id as "positionId", i.id as "institutionId", i.human_id as "institutionHumanId",
             i.district_id as "districtId", q.id as "squadId", q.name as "squadName",
             q.sport_id as "sportId", sp.code as "sportCode"
      from positions p
      join institutions i on i.id = p.scope_id
      join squads q on q.institution_id = i.id and q.active and q.deleted_at is null
      join sports sp on sp.id = q.sport_id
      where p.role = 'institution_head' and p.is_active and p.holder_user_id is not null
      order by i.name, q.name`)) as unknown as {
      rows: {
        positionId: string;
        institutionId: string;
        institutionHumanId: string;
        districtId: string;
        squadId: string;
        squadName: string;
        sportId: string;
        sportCode: string;
      }[];
    }
  ).rows.filter((r) => !skip.includes(r.institutionId));
  const row = rows[0]!;
  return { ...row, token: await h.tokenForPosition(row.positionId) };
}

let counter = 0;
/** A distinct, valid registration body (names and phones vary so duplicate detection stays quiet). */
export function newAthlete(
  place: { institutionId: string; sportId: string; squadId?: string | null },
  over: Record<string, unknown> = {},
) {
  counter += 1;
  const n = counter;
  const given = ['Zorawar', 'Ishita', 'Kunwar', 'Yashasvi', 'Tejaswini', 'Hridaan', 'Ojasvi', 'Vihaan'][
    n % 8
  ];
  const family = ['Qureshi', 'Fernandes', 'Lepcha', 'Tirkey', 'Bhutia', 'Sangma', 'Marak', 'Lyngdoh'][
    (n * 3) % 8
  ];
  return {
    nameEn: `${given} ${family} ${String.fromCharCode(65 + (n % 26))}${String.fromCharCode(65 + ((n * 7) % 26))}`,
    dateOfBirth: `20${10 + (n % 3)}-0${1 + (n % 9)}-1${n % 9}`,
    sex: n % 2 ? 'F' : 'M',
    institutionId: place.institutionId,
    sportId: place.sportId,
    squadId: place.squadId ?? null,
    guardians: [
      {
        name: `Parent ${n}`,
        relationship: 'mother',
        phone: `9${String(700000000 + n * 7919).padStart(9, '0')}`,
        isPrimary: true,
      },
    ],
    consent: null,
    ...over,
  };
}
