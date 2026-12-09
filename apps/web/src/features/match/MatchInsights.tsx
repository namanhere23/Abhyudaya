import { useMutation } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { fmtDateTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { useLang } from '../registry/shared';
import { matchError } from './shared';

/**
 * AI coaching notes (P25), written on request in the reader's language from the measured facts only: the
 * model sees P1, P2… and numbers, never a name. Names are put back here, on the device.
 */
export function MatchInsights({ id, name }: { id: string; name: (key: string) => string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const write = useMutation({ mutationFn: (l: 'en' | 'hi') => client.match.insights(id, l) });
  // Notes are shown in the language they were written in, which is the reader's when they asked.
  const current = write.data && write.variables === lang ? write.data : null;
  const data = current?.insights;
  return (
    <Card>
      <CardHeader
        title={t('match.insights.title')}
        description={t('match.insights.intro')}
        actions={
          !data && (
            <Button
              variant="secondary"
              icon={<Sparkles size={16} aria-hidden />}
              loading={write.isPending}
              onClick={() => write.mutate(lang)}
            >
              {t('match.insights.write')}
            </Button>
          )
        }
      />
      {(data || write.isError) && (
        <CardBody className="flex flex-col gap-4 text-sm">
          {write.isError && (
            <p role="alert" className="text-danger">
              {matchError(t, write.error)}
            </p>
          )}
          {data && (
            <>
              <p>{data.summary}</p>
              <ul className="flex flex-col gap-3">
                {data.players.map((p) => (
                  <li key={p.player} className="rounded-md border border-line p-3">
                    <h3 className="font-semibold">{name(p.player)}</h3>
                    <dl className="mt-1 grid gap-1 sm:grid-cols-[8rem_1fr]">
                      <dt className="text-ink-muted">{t('match.insights.strengths')}</dt>
                      <dd>{p.strengths}</dd>
                      <dt className="text-ink-muted">{t('match.insights.focus')}</dt>
                      <dd>{p.focus}</dd>
                      <dt className="text-ink-muted">{t('match.insights.drill')}</dt>
                      <dd>{p.drill}</dd>
                    </dl>
                  </li>
                ))}
              </ul>
              {data.team && (
                <p>
                  <span className="font-semibold">{t('match.insights.team')}</span> {data.team}
                </p>
              )}
              <p className="text-xs text-ink-muted">
                {t('match.insights.note', { model: current!.model, at: fmtDateTime(current!.generatedAt) })}
              </p>
            </>
          )}
        </CardBody>
      )}
    </Card>
  );
}
