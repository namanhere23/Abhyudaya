import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, type DprKind } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Field, Select, Textarea } from '../../components/ui/fields';
import { Badge } from '../../components/ui/StatusChip';
import { useToast } from '../../components/ui/Toast';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { pick, useLang, useLookups } from '../registry/shared';

export const DPR_KINDS: DprKind[] = ['correction', 'access', 'erasure', 'nomination'];

const problem = (err: unknown, fallback: string) =>
  err instanceof ApiError ? (err.problem?.detail ?? err.message) : fallback;

/** Raise a grievance about this athlete's record or treatment, and follow the ones already raised (FR-ADM-06). */
export function GrievanceCard({ athleteId }: { athleteId: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const lookups = useLookups();
  const categories = lookups.data?.reasonCodes.grievance_category ?? [];
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string>();
  const mine = useQuery({
    queryKey: ['portal', 'grievances'],
    queryFn: () => client.governance.grievances.list(),
  });
  const grievances = mine.data?.filter((g) => g.subjectType !== 'athlete' || g.subjectId === athleteId);
  const submit = useMutation({
    mutationFn: () =>
      client.governance.grievances.submit({ category, description: description.trim(), athleteId }),
    onSuccess: async (g) => {
      toast({ message: t('portal.ackShown', { ack: g.ackNumber, date: fmtDate(g.dueAt) }), tone: 'success' });
      setDescription('');
      setCategory('');
      await qc.invalidateQueries({ queryKey: ['portal', 'grievances'] });
    },
    onError: (err) => setError(problem(err, t('errors.networkNotSaved'))),
  });
  const label = (code: string) => {
    const c = categories.find((x) => x.code === code);
    return c ? pick(lang, c.labelEn, c.labelHi) : code;
  };

  return (
    <Card aria-label={t('portal.grievances')}>
      <CardHeader title={t('portal.grievances')} />
      <CardBody className="flex flex-col gap-4">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setError(undefined);
            submit.mutate();
          }}
        >
          <Field label={t('grievance.category')} required>
            {({ id }) => (
              <Select id={id} value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="" />
                {categories.map((c) => (
                  <option key={c.code} value={c.code}>
                    {pick(lang, c.labelEn, c.labelHi)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field
            label={t('grievance.description')}
            hint={t('grievance.descriptionHint')}
            error={error}
            required
          >
            {({ id, describedBy, invalid }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            )}
          </Field>
          <Button
            type="submit"
            className="self-start"
            loading={submit.isPending}
            disabled={!category || description.trim().length < 10}
          >
            {t('grievance.submit')}
          </Button>
        </form>
        {!!grievances?.length && (
          <section aria-label={t('grievance.mine')} className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t('grievance.mine')}</h3>
            <ul className="flex flex-col divide-y divide-line text-sm">
              {grievances.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-medium tabular">{g.ackNumber}</span> · {label(g.category)}
                  </span>
                  <Badge tone={g.status === 'open' ? 'insight' : 'neutral'}>
                    {t(`grievance.status.${g.status}`)}
                  </Badge>
                  {g.resolution && <p className="w-full text-ink-muted">{g.resolution}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </CardBody>
    </Card>
  );
}

/** Data-principal requests: correction, a copy, erasure or a nominee (FR-ADM-07). */
export function RequestCard({ athleteId }: { athleteId: string }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [kind, setKind] = useState<DprKind>('correction');
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string>();
  const mine = useQuery({
    queryKey: ['portal', 'requests'],
    queryFn: () => client.governance.requests.list(),
  });
  const requests = mine.data?.filter((r) => !r.athleteId || r.athleteId === athleteId);
  const file = useMutation({
    mutationFn: () => client.governance.requests.file({ kind, athleteId, details: details.trim() }),
    onSuccess: async (r) => {
      toast({ message: t('portal.requestShown', { ref: r.ref, date: fmtDate(r.dueAt) }), tone: 'success' });
      setDetails('');
      await qc.invalidateQueries({ queryKey: ['portal', 'requests'] });
    },
    onError: (err) => setError(problem(err, t('errors.networkNotSaved'))),
  });

  return (
    <Card aria-label={t('portal.requests')}>
      <CardHeader title={t('portal.requests')} description={t('portal.correctionHint')} />
      <CardBody className="flex flex-col gap-4">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setError(undefined);
            file.mutate();
          }}
        >
          <Field label={t('privacy.kindField')} required>
            {({ id }) => (
              <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as DprKind)}>
                {DPR_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`privacy.kindLabel.${k}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('privacy.details')} hint={t('privacy.detailsHint')} error={error} required>
            {({ id, describedBy, invalid }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
              />
            )}
          </Field>
          <Button
            type="submit"
            className="self-start"
            loading={file.isPending}
            disabled={details.trim().length < 5}
          >
            {t('privacy.submit')}
          </Button>
        </form>
        {!!requests?.length && (
          <ul className="flex flex-col divide-y divide-line text-sm">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-medium tabular">{r.ref}</span> · {t(`privacy.kindLabel.${r.kind}`)}
                </span>
                <Badge tone={r.status === 'open' ? 'insight' : 'neutral'}>
                  {t(`privacy.statusLabel.${r.status}`)}
                </Badge>
                {r.response && <p className="w-full text-ink-muted">{r.response}</p>}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
