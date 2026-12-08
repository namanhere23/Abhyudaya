import ExcelJS from 'exceljs';
import { asc, eq } from 'drizzle-orm';
import { toCsv } from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { translate } from '@khel/i18n';
import { AppError, RuleViolationError, ValidationError } from '../../../lib/errors';
import type { ConfigService } from '../../config/service';
import type { PolicyService } from '../../../policy/service';
import type { AuthUser } from '../../../policy/types';
import type { CellError } from './cells';
import { COLUMNS, type ImportKind } from './columns';
import { loadContext } from './context';
import { PLANNERS, type PlanDeps } from './plan';
import { planResults } from './plan-results';
import type { AssessmentService } from '../../assessment/service';
import { readSheet } from './read';

export interface ImportFile {
  filename: string;
  bytes: Buffer;
}

export interface ReportError extends CellError {
  message: string;
  messageHi: string;
}

export interface ImportReport {
  kind: ImportKind;
  total: number;
  valid: number;
  invalidRows: number;
  missingColumns: string[];
  unknownColumns: string[];
  errors: ReportError[];
  /** True when more problems exist than are listed. */
  truncated: boolean;
}

const MAX_LISTED_ERRORS = 1000;
export type ImportCapability = 'athletes.manage' | 'coaches.manage' | 'results.enter';
const CAPABILITY: Record<ImportKind, ImportCapability> = {
  athletes: 'athletes.manage',
  guardians: 'athletes.manage',
  enrolments: 'athletes.manage',
  coaches: 'coaches.manage',
  squads: 'coaches.manage',
  results: 'results.enter',
};
export const importCapability = (kind: ImportKind) => CAPABILITY[kind];

/**
 * Bulk registry import (PRD FR-REG-09): template → dry run with every problem listed by row and column in
 * English and Hindi → commit. A commit is one transaction: it writes every valid row or nothing, and a
 * file with problems is written only when the user explicitly accepts skipping those rows.
 */
export class ImportService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly deps: Omit<PlanDeps, 'user' | 'ctx'>,
    private readonly results?: { assessment: AssessmentService; isDemo: boolean },
  ) {}

  private async plan(user: AuthUser, kind: ImportKind, file: ImportFile, ex: DbOrTx) {
    const columns = COLUMNS[kind];
    const maxRows = await this.config.get<number>('registry.import_max_rows', ex);
    const sheet = await readSheet(file.filename, file.bytes, columns, maxRows);
    const ctx = await loadContext(
      this.policy,
      user,
      CAPABILITY[kind],
      { athletes: kind === 'guardians' || kind === 'enrolments', coaches: kind === 'squads' },
      ex,
    );
    const { plans, errors } = sheet.missing.length
      ? { plans: [], errors: [] }
      : kind === 'results'
        ? await planResults(
            sheet.rows,
            { user, policy: this.policy, config: this.config, ...this.resultDeps() },
            ex,
          )
        : await PLANNERS[kind](sheet.rows, { ...this.deps, user, ctx }, ex);
    const label = new Map(columns.map((c) => [c.key, c]));
    const render = (e: CellError): ReportError => {
      const col = label.get(e.column);
      const params = Object.fromEntries(Object.entries(e.params ?? {}).map(([k, v]) => [k, v]));
      return {
        ...e,
        message: `${col?.en ?? e.column}: ${translate('en', `import.errors.${e.code}`, params)}`,
        messageHi: `${col?.hi ?? e.column}: ${translate('hi', `import.errors.${e.code}`, params)}`,
      };
    };
    errors.sort((a, b) => a.row - b.row);
    const report: ImportReport = {
      kind,
      total: sheet.rows.length,
      valid: plans.length,
      invalidRows: new Set(errors.map((e) => e.row)).size,
      missingColumns: sheet.missing,
      unknownColumns: sheet.unknown,
      errors: errors.slice(0, MAX_LISTED_ERRORS).map(render),
      truncated: errors.length > MAX_LISTED_ERRORS,
    };
    return { report, plans };
  }

  private resultDeps() {
    if (!this.results) throw new Error('Result import needs the assessment service');
    return this.results;
  }

  /** Checks a file without writing anything. */
  async dryRun(user: AuthUser, kind: ImportKind, file: ImportFile): Promise<ImportReport> {
    return (await this.plan(user, kind, file, this.db)).report;
  }

  /** Writes the file's valid rows atomically. Rows with problems are skipped only with `acceptPartial`. */
  async commit(user: AuthUser, kind: ImportKind, file: ImportFile, acceptPartial: boolean) {
    return this.db.transaction(async (tx) => {
      const { report, plans } = await this.plan(user, kind, file, tx);
      if (report.missingColumns.length)
        throw new ValidationError(
          `The file is missing required columns: ${report.missingColumns.join(', ')}`,
        );
      if (!plans.length) throw new RuleViolationError('import_empty', 'No row in the file can be imported');
      if (report.invalidRows && !acceptPartial)
        throw new RuleViolationError(
          'import_has_errors',
          `${report.invalidRows} row(s) have problems. Fix them, or confirm that only the ${plans.length} valid row(s) should be imported.`,
        );
      const records: { row: number; id: string; humanId?: string }[] = [];
      for (const p of plans) {
        try {
          records.push({ row: p.row, ...(await p.apply(tx)) });
        } catch (e) {
          // Anything the dry run could not foresee (a record changed meanwhile) aborts the whole file.
          if (e instanceof AppError)
            throw new RuleViolationError(
              'import_row_failed',
              `Row ${p.row}: ${e.detail ?? e.message}. Nothing was imported.`,
            );
          throw e;
        }
      }
      return { kind, created: records.length, skipped: report.invalidRows, records };
    });
  }

  /** The template: CSV (header only) or XLSX (data sheet plus bilingual instructions and the sport codes). */
  async template(kind: ImportKind, format: 'csv' | 'xlsx'): Promise<Buffer> {
    const columns = COLUMNS[kind];
    const header = columns.map((c) => (c.required ? `${c.key}*` : c.key));
    if (format === 'csv') return Buffer.from(toCsv([header]), 'utf8');

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Khel Pragati';
    const data = wb.addWorksheet('Data');
    data.addRow(header);
    data.getRow(1).font = { bold: true };
    columns.forEach((c, i) => {
      const cell = data.getRow(1).getCell(i + 1);
      cell.note = `${c.en} / ${c.hi}\n${c.help}\n${c.helpHi}`;
      data.getColumn(i + 1).width = Math.max(14, c.key.length + 4);
      // Text format stops Excel turning IDs and phone numbers into numbers or dates.
      data.getColumn(i + 1).numFmt = '@';
    });
    data.views = [{ state: 'frozen', ySplit: 1 }];

    const help = wb.addWorksheet('Instructions');
    help.addRow(['Column', 'English', 'हिंदी', 'Required / आवश्यक', 'How to fill', 'कैसे भरें']);
    help.getRow(1).font = { bold: true };
    for (const c of columns) help.addRow([c.key, c.en, c.hi, c.required ? 'Yes / हाँ' : '', c.help, c.helpHi]);
    help.columns.forEach((col) => (col.width = 28));

    const sports = await this.db
      .select({ code: s.sports.code, name: s.sports.name, nameHi: s.sports.nameHi })
      .from(s.sports)
      .where(eq(s.sports.active, true))
      .orderBy(asc(s.sports.code));
    const codes = wb.addWorksheet('Sport codes');
    codes.addRow(['Code', 'Sport', 'खेल']);
    codes.getRow(1).font = { bold: true };
    for (const sp of sports) codes.addRow([sp.code, sp.name, sp.nameHi]);
    codes.columns.forEach((col) => (col.width = 24));

    return Buffer.from(await wb.xlsx.writeBuffer());
  }
}
