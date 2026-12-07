import { and, desc, eq } from 'drizzle-orm';
import { schema as s, type Db } from '@khel/db';
import { NotFoundError, RuleViolationError } from '../../lib/errors';
import type { AuthUser } from '../../policy/types';

export interface SavedViewInput {
  name: string;
  path: string;
  filters: Record<string, unknown>;
  isDefault: boolean;
}

const MAX_VIEWS = 50;

/** A user's saved dashboard views (FR-DSH-07): a path with its filters, one of them the default. */
export class SavedViews {
  constructor(private readonly db: Db) {}

  private view(r: typeof s.savedViews.$inferSelect) {
    return {
      id: r.id,
      name: r.name,
      path: r.path,
      filters: r.filters,
      isDefault: r.isDefault,
      createdAt: r.createdAt.toISOString(),
    };
  }

  async list(user: AuthUser) {
    const rows = await this.db
      .select()
      .from(s.savedViews)
      .where(eq(s.savedViews.userId, user.userId))
      .orderBy(desc(s.savedViews.isDefault), s.savedViews.name);
    return rows.map((r) => this.view(r));
  }

  async create(user: AuthUser, input: SavedViewInput) {
    return this.db.transaction(async (tx) => {
      const mine = await tx
        .select({ id: s.savedViews.id })
        .from(s.savedViews)
        .where(eq(s.savedViews.userId, user.userId));
      if (mine.length >= MAX_VIEWS)
        throw new RuleViolationError(
          'too_many_views',
          `Keep at most ${MAX_VIEWS} saved views; delete one first`,
        );
      if (input.isDefault)
        await tx
          .update(s.savedViews)
          .set({ isDefault: false, updatedAt: new Date() })
          .where(eq(s.savedViews.userId, user.userId));
      const [row] = await tx
        .insert(s.savedViews)
        .values({ userId: user.userId, ...input })
        .returning();
      return this.view(row!);
    });
  }

  async remove(user: AuthUser, id: string) {
    const gone = await this.db
      .delete(s.savedViews)
      .where(and(eq(s.savedViews.id, id), eq(s.savedViews.userId, user.userId)))
      .returning({ id: s.savedViews.id });
    if (!gone.length) throw new NotFoundError('Saved view');
    return { id, deleted: true };
  }
}
