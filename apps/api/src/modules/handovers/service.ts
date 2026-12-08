import { and, desc, eq, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';
import { translate, type Lang } from '@khel/i18n';
import type { HandoverBoard, HandoverNote, HandoverSource } from '@khel/core/handovers';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  PreconditionFailedError,
  RuleViolationError,
} from '../../lib/errors';
import type { AuthUser } from '../../policy/types';
import type { Services } from '../../types';
import { AnalyticsService } from '../analytics/service';
import { AthleteHistory } from '../athlete-insights/history';
import { GoalsService } from '../goals/service';
import { answerHandover, createHandoverReader } from './answer';

const packets = s.athleteHandovers;
const receipts = s.handoverReceipts;
export const HANDOVER = 'handover.manage';

export class HandoverService {
  constructor(private readonly services: Pick<Services, 'db' | 'policy' | 'env' | 'config'>) {}

  private async access(user: AuthUser, athlete: string, ex: DbOrTx = this.services.db) {
    await this.services.policy.assertAthlete(user, HANDOVER, athlete, ex);
    const query = ex
      .select({ purposes: s.athletes.consentPurposes, name: s.athletes.nameEn, nameHi: s.athletes.nameHi })
      .from(s.athletes)
      .where(eq(s.athletes.id, athlete));
    const [row] = ex === this.services.db ? await query : await query.for('share');
    if (!row) throw new NotFoundError('Athlete');
    if (!row.purposes.includes('development_monitoring'))
      throw new RuleViolationError(
        'consent_required',
        'Athlete development consent is required to open a handover.',
      );
    return { external: row.purposes.includes('external_sharing'), names: [row.name, row.nameHi ?? ''] };
  }

  private async records(user: AuthUser, athlete: string, lang: Lang) {
    const { db, policy, config } = this.services;
    const records: HandoverSource[] = [];
    if (await policy.ruleFor(user.role, 'goals.view')) {
      const service = new GoalsService(db, policy, config, new AnalyticsService(db, policy, config));
      const goals = (await service.list(user, athlete)).goals;
      for (const goal of goals.filter((g) => g.status === 'active' || g.status === 'proposed').slice(0, 8)) {
        const title = lang === 'hi' ? goal.titleHi || goal.titleEn : goal.titleEn;
        const target = goal.targetValue === null ? '' : ' · ' + goal.targetValue + ' ' + (goal.unit ?? '');
        records.push({
          id: goal.id,
          kind: 'goal',
          date: goal.targetDate,
          text: translate(lang, 'handover.goalRecord', {
            title: title + target,
            status: translate(lang, 'handover.' + goal.status),
          }),
        });
      }
    }
    if (await policy.ruleFor(user.role, 'results.view')) {
      const tests = await new AthleteHistory(db, policy).assessments(user, athlete, {});
      const latest = tests.flatMap((test) => {
        const point = test.points.at(-1);
        return point
          ? [
              {
                id: point.resultId,
                kind: 'assessment' as const,
                date: point.measuredOn,
                text:
                  (lang === 'hi' ? test.nameHi || test.nameEn : test.nameEn) +
                  ' · ' +
                  point.value +
                  ' ' +
                  test.unit,
              },
            ]
          : [];
      });
      records.push(...latest.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10));
    }
    return records;
  }

  private async visible(user: AuthUser, athlete: string, lang: Lang, id?: string) {
    const { db } = this.services;
    const rows = await db
      .select({
        p: packets,
        author: s.users.displayName,
        authorHi: s.users.displayNameHi,
        readAt: receipts.createdAt,
        readers: sql<number>`(select count(*)::int from handover_receipts hr where hr.handover_id = ${packets.id})`,
      })
      .from(packets)
      .innerJoin(s.users, eq(packets.authorId, s.users.id))
      .leftJoin(receipts, and(eq(receipts.handoverId, packets.id), eq(receipts.readerId, user.userId)))
      .where(
        and(
          eq(packets.athleteId, athlete),
          id ? eq(packets.id, id) : undefined,
          or(eq(packets.authorId, user.userId), isNotNull(packets.publishedAt)),
        ),
      )
      .orderBy(desc(packets.updatedAt), desc(packets.id));
    return rows.map(({ p, author, authorHi, readAt, readers }) => ({
      id: p.id,
      author: lang === 'hi' ? authorHi || author : author,
      mine: p.authorId === user.userId,
      read: !!readAt,
      readers,
      publishedAt: p.publishedAt?.toISOString() ?? null,
      updatedAt: p.updatedAt.toISOString(),
      version: p.version,
      notes: { worked: p.worked, tried: p.tried, checkNext: p.checkNext },
    }));
  }

  async board(user: AuthUser, athlete: string, lang: Lang): Promise<HandoverBoard> {
    const { external } = await this.access(user, athlete);
    const [list, records] = await Promise.all([
      this.visible(user, athlete, lang),
      this.records(user, athlete, lang),
    ]);
    return { packets: list, records, external };
  }

  async save(user: AuthUser, athlete: string, id: string, version: number, notes: HandoverNote) {
    return this.services.db.transaction(async (tx) => {
      await this.access(user, athlete, tx);
      if (version === 0) {
        const [newRow] = await tx
          .insert(packets)
          .values({ id, athleteId: athlete, authorId: user.userId, ...notes })
          .onConflictDoNothing()
          .returning({ id: packets.id, version: packets.version });
        if (newRow) return newRow;
      } else {
        const [updated] = await tx
          .update(packets)
          .set({ ...notes, version: version + 1 })
          .where(
            and(
              eq(packets.id, id),
              eq(packets.athleteId, athlete),
              eq(packets.authorId, user.userId),
              eq(packets.version, version),
              isNull(packets.publishedAt),
            ),
          )
          .returning({ id: packets.id, version: packets.version });
        if (updated) return updated;
      }
      throw new PreconditionFailedError();
    });
  }
  async publish(user: AuthUser, athlete: string, id: string, version: number) {
    return this.services.db.transaction(async (tx) => {
      await this.access(user, athlete, tx);
      const [published] = await tx
        .update(packets)
        .set({ publishedAt: new Date(), version: version + 1 })
        .where(
          and(
            eq(packets.athleteId, athlete),
            eq(packets.id, id),
            eq(packets.authorId, user.userId),
            eq(packets.version, version),
            isNull(packets.publishedAt),
          ),
        )
        .returning({ id: packets.id });
      if (!published) throw new PreconditionFailedError();
      return published;
    });
  }
  async read(user: AuthUser, athlete: string, id: string) {
    return this.services.db.transaction(async (tx) => {
      await this.access(user, athlete, tx);
      const [row] = await tx
        .select({ author: packets.authorId })
        .from(packets)
        .where(and(eq(packets.id, id), eq(packets.athleteId, athlete), isNotNull(packets.publishedAt)));
      if (!row) throw new NotFoundError('Shared handover');
      if (row.author === user.userId)
        throw new ConflictError('Only another coach or institution head can acknowledge a handover.');
      await tx.insert(receipts).values({ handoverId: id, readerId: user.userId }).onConflictDoNothing();
      return { id };
    });
  }
  async ask(
    user: AuthUser,
    athlete: string,
    id: string,
    question: string,
    lang: Lang,
    useAi: boolean,
    history = false,
  ) {
    const { external, names } = await this.access(user, athlete);
    const list = await this.visible(user, athlete, lang, history ? undefined : id);
    const packet = list.find((p) => p.id === id);
    if (!packet) throw new NotFoundError('Handover');
    const previous = history
      ? list
          .filter(
            (p) => p.id !== id && p.publishedAt && p.publishedAt <= (packet.publishedAt ?? packet.updatedAt),
          )
          .slice(0, 3)
      : [];
    const references = [packet, ...previous];
    const notes: HandoverSource[] = references.flatMap((note) =>
      (['worked', 'tried', 'checkNext'] as const).flatMap((kind) =>
        note.notes[kind]
          ? [
              {
                kind,
                id: note.id + '/' + kind,
                text: note.notes[kind],
                date: note.publishedAt ?? note.updatedAt,
              },
            ]
          : [],
      ),
    );
    const sources = [...notes, ...(await this.records(user, athlete, lang))];
    const reader = external && useAi ? createHandoverReader(this.services.env) : undefined;
    const answer = await answerHandover(question, sources, reader, [
      ...names,
      ...references.map((p) => p.author),
    ]);
    const current = await this.access(user, athlete);
    if (answer.mode === 'model' && !current.external)
      throw new ForbiddenError('Sharing consent changed during this request.');
    return answer;
  }
}
