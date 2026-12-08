import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader, CardBody } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { fmtDate } from '../../lib/format';

export function AskHandover({
  athleteId,
  packetId,
  lang,
  external,
  hasHistory,
  openPacket,
}: {
  athleteId: string;
  packetId: string;
  lang: string;
  external: boolean;
  hasHistory: boolean;
  openPacket: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const [question, setQuestion] = useState('');
  const [useAi, setUseAi] = useState(false);
  const [history, setHistory] = useState(false);
  const result = useMutation({
    mutationFn: (ask: string) =>
      client.handovers.ask(athleteId, packetId, ask, lang, external && useAi, history),
  });
  return (
    <Card id="ask-handover" className="scroll-mt-36">
      <CardHeader title={t('handover.answer')} />
      <CardBody className="grid gap-4">
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            result.mutate(question.trim());
          }}
        >
          <div className="flex flex-wrap gap-2">
            {(['checkNext', 'tried', 'goal'] as const).map((k) => (
              <Button
                key={k}
                variant="secondary"
                size="sm"
                disabled={result.isPending}
                onClick={() => {
                  const q = t('handover.follow.' + k);
                  setQuestion(q);
                  result.mutate(q);
                }}
              >
                {t('handover.follow.' + k)}
              </Button>
            ))}
          </div>
          <label className="grid gap-1 text-sm font-medium">
            {t('handover.question')}
            <input
              maxLength={800}
              className="rounded-lg border border-line-input bg-surface px-3 py-2"
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                result.reset();
              }}
            />
          </label>
          {external && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={useAi}
                onChange={(e) => {
                  setUseAi(e.target.checked);
                  result.reset();
                }}
              />
              {t('handover.modelOption')}
            </label>
          )}
          {hasHistory && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={history}
                onChange={(e) => {
                  setHistory(e.target.checked);
                  result.reset();
                }}
              />
              {t('handover.includeHistory')}
            </label>
          )}
          <p className="text-sm text-ink-muted">
            {t('handover.' + (external && useAi ? 'modelHelp' : 'localHelp'))}
          </p>
          <div>
            <Button
              type="submit"
              icon={<Search className="size-4" />}
              loading={result.isPending}
              disabled={question.trim().length < 2}
            >
              {t('handover.ask')}
            </Button>
          </div>
        </form>
        {result.isError && <ErrorState error={result.error} />}
        {result.data && (
          <div aria-live="polite" className="grid gap-3 rounded-lg border border-line bg-sunken p-4">
            <span className="text-xs font-semibold text-ink-muted">{t('handover.' + result.data.mode)}</span>
            {result.data.open && <p>{t('handover.unknown')}</p>}
            {result.data.matches.map((s) => (
              <blockquote key={s.id} className="border-l-2 border-action pl-3">
                <p className="whitespace-pre-wrap break-words">{s.text}</p>
                <a
                  className="text-xs text-action underline"
                  href={'#source-' + s.id}
                  onClick={() => {
                    const [id, field] = s.id.split('/');
                    if (field && id !== packetId && id) openPacket(id);
                  }}
                >
                  {t('handover.source')} · {t('handover.kinds.' + s.kind)} · {fmtDate(s.date)}
                </a>
              </blockquote>
            ))}
            {result.data.followUp && (
              <p className="text-sm">
                {t('handover.next')} · {t('handover.follow.' + result.data.followUp)}
              </p>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
