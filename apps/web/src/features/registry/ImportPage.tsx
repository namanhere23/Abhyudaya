import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Download, Upload } from 'lucide-react';
import {
  IMPORT_KINDS,
  type ImportKind,
  type ImportReport,
  type ImportResult,
  type UploadFile,
} from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Checkbox, Field, Input } from '../../components/ui/fields';
import { useSession } from '../../lib/session';
import { SelectField } from './form';
import { PageHeader, fileToBase64, ruleCode, saveBytes, useLang } from './shared';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Bulk import (FR-REG-09): download the template, check the file (nothing is written), then import it in
 * one step. A file with problems is imported only after the user agrees to skip the rows listed.
 */
export function ImportPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const qc = useQueryClient();
  const { client, can } = useSession();
  const kinds = IMPORT_KINDS.filter(
    (k) =>
      can(
        k === 'coaches' || k === 'squads'
          ? 'coaches.manage'
          : k === 'results'
            ? 'results.enter'
            : 'athletes.manage',
      ) !== undefined,
  );
  const [kind, setKind] = useState<ImportKind>(kinds[0] ?? 'athletes');
  const [file, setFile] = useState<UploadFile | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [acceptPartial, setAcceptPartial] = useState(false);

  const reset = () => {
    setReport(null);
    setResult(null);
    setAcceptPartial(false);
  };
  const template = async (format: 'csv' | 'xlsx') =>
    saveBytes(
      await client.registry.import.template(kind, format),
      `khel-pragati-${kind}-template.${format}`,
      format === 'csv' ? 'text/csv' : XLSX,
    );

  const check = useMutation({
    mutationFn: (f: UploadFile) => client.registry.import.dryRun(kind, f),
    onSuccess: setReport,
  });
  const commit = useMutation({
    mutationFn: () => client.registry.import.commit(kind, file!, acceptPartial),
    onSuccess: async (r) => {
      setResult(r);
      await qc.invalidateQueries({ queryKey: ['registry'] });
    },
  });

  const onFile = async (f: File | undefined) => {
    reset();
    if (!f) return setFile(null);
    const upload = { filename: f.name, contentBase64: await fileToBase64(f) };
    setFile(upload);
    check.mutate(upload);
  };

  const blocked =
    !report ||
    report.missingColumns.length > 0 ||
    report.valid === 0 ||
    (report.invalidRows > 0 && !acceptPartial);
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <PageHeader title={t('registry.import.title')} intro={t('registry.import.intro')} />
      <Card>
        <CardHeader title={t('registry.import.step1')} />
        <CardBody className="flex flex-wrap items-end gap-3">
          <SelectField
            className="min-w-56"
            label={t('registry.import.kind')}
            value={kind}
            onChange={(v) => {
              setKind(v as ImportKind);
              setFile(null);
              reset();
            }}
            options={kinds.map((k) => ({ value: k, label: t(`registry.import.kinds.${k}`) }))}
          />
          <Button
            variant="secondary"
            icon={<Download aria-hidden className="size-4" />}
            onClick={() => void template('xlsx')}
          >
            {t('registry.import.templateXlsx')}
          </Button>
          <Button
            variant="ghost"
            icon={<Download aria-hidden className="size-4" />}
            onClick={() => void template('csv')}
          >
            {t('registry.import.templateCsv')}
          </Button>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={t('registry.import.step2')} description={t('registry.import.step2Intro')} />
        <CardBody>
          <Field label={t('registry.import.file')} hint={t('registry.import.fileHint')}>
            {({ id, describedBy }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                type="file"
                accept=".csv,.xlsx"
                className="h-auto py-2"
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
            )}
          </Field>
          {check.isPending && <p className="mt-3 text-sm text-ink-muted">{t('registry.import.checking')}</p>}
          {check.isError && (
            <p role="alert" className="mt-3 text-sm text-danger">
              {check.error.message}
            </p>
          )}
        </CardBody>
      </Card>

      {report && (
        <Card>
          <CardHeader
            title={t('registry.import.reportTitle')}
            description={t('registry.import.summary', {
              total: report.total,
              valid: report.valid,
              invalid: report.invalidRows,
            })}
          />
          <CardBody className="flex flex-col gap-4">
            {report.missingColumns.length > 0 && (
              <p role="alert" className="text-sm text-danger">
                {t('registry.import.missingColumns', { list: report.missingColumns.join(', ') })}
              </p>
            )}
            {report.unknownColumns.length > 0 && (
              <p className="text-sm text-ink-muted">
                {t('registry.import.unknownColumns', { list: report.unknownColumns.join(', ') })}
              </p>
            )}
            {report.errors.length > 0 && (
              <div className="max-h-96 overflow-auto rounded-[var(--radius-card)] border border-line">
                <table className="w-full text-sm">
                  <caption className="sr-only">{t('registry.import.reportTitle')}</caption>
                  <thead className="sticky top-0 bg-sunken text-left">
                    <tr>
                      <th scope="col" className="px-3 py-2 tabular">
                        {t('registry.import.row')}
                      </th>
                      <th scope="col" className="px-3 py-2">
                        {t('registry.import.problem')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.errors.map((e, i) => (
                      <tr key={i} className="border-t border-line">
                        <td className="px-3 py-1.5 align-top tabular">{e.row}</td>
                        <td className="px-3 py-1.5">{lang === 'hi' ? e.messageHi : e.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {report.truncated && <p className="text-sm text-ink-muted">{t('registry.import.truncated')}</p>}
            {report.invalidRows > 0 && report.valid > 0 && !report.missingColumns.length && (
              <Checkbox
                checked={acceptPartial}
                onCheckedChange={setAcceptPartial}
                label={t('registry.import.acceptPartial', {
                  valid: report.valid,
                  invalid: report.invalidRows,
                })}
              />
            )}
            {!result && (
              <Button
                className="self-start"
                icon={<Upload aria-hidden className="size-4" />}
                disabled={blocked}
                loading={commit.isPending}
                onClick={() => commit.mutate()}
              >
                {t('registry.import.commit', { count: report.valid })}
              </Button>
            )}
            {commit.isError && (
              <p role="alert" className="text-sm text-danger">
                {ruleCode(commit.error) === 'import_has_errors'
                  ? t('registry.import.fixOrAccept')
                  : commit.error.message}
              </p>
            )}
            {result && (
              <p role="status" className="text-sm font-medium">
                {t('registry.import.done', { created: result.created, skipped: result.skipped })}
              </p>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
