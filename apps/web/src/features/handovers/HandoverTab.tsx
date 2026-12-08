import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ArrowUpRight, BookOpenText, CheckCheck, PenLine, Send } from 'lucide-react';
import { uuidv7 } from '@khel/core';
import type { HandoverNote, HandoverPacket } from '@khel/core/handovers';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Badge } from '../../components/ui/StatusChip';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { fmtDate } from '../../lib/format';
import { AskHandover } from './AskHandover';
import { HandoverChecklist } from './HandoverChecklist';

const fields = ['worked', 'tried', 'checkNext'] as const;
const emptyNote = { worked: '', tried: '', checkNext: '' };
const inputClass = 'w-full rounded-lg border border-line-input bg-surface px-3 py-2 text-sm text-ink';
type Editor = { id: string; version: number; notes: HandoverNote };

export default function HandoverTab({ athleteId }: { athleteId: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('hi') ? 'hi' : 'en';
  const { client, me } = useSession();
  const q = useQuery({
    queryKey: ['handovers', me?.user.id, me?.position.id, athleteId, lang],
    enabled: !!me,
    queryFn: () => client.handovers.board(athleteId, lang),
    retry: false,
    gcTime: 0,
  });
  const [selected, setSelected] = useState<string | null>(null);
  const [edit, setEdit] = useState<Editor | null>(null);
  const [notice, setNotice] = useState('');
  const list = q.data?.packets ?? [];
  const packet = list.find((p) => p.id === selected) ?? list[0];
  const change = useMutation({
    mutationFn: async (action: 'save' | 'publish' | 'read') => {
      if (action === 'save' && edit) {
        await client.handovers.save(athleteId, edit.id, edit.version, edit.notes);
        return { id: edit.id, key: 'saved' };
      }
      if (!packet) throw new Error(t('handover.choose'));
      if (action === 'publish') await client.handovers.publish(athleteId, packet.id, packet.version);
      else await client.handovers.acknowledge(athleteId, packet.id);
      return { id: packet.id, key: action === 'publish' ? 'publishOk' : 'acknowledged' };
    },
    onSuccess: async ({ id, key }) => {
      setEdit(null);
      setSelected(id);
      setNotice(t('handover.' + key));
      await q.refetch();
    },
  });
  function start(p?: HandoverPacket) {
    change.reset();
    setNotice('');
    setEdit(
      p
        ? { id: p.id, version: p.version, notes: { ...p.notes } }
        : { id: uuidv7(), version: 0, notes: { ...emptyNote } },
    );
  }
  if (q.isPending) return <Skeleton className="h-72" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const data = q.data;
  return (
    <div className="grid gap-4">
      <Card className="overflow-hidden border-t-4 border-t-action">
        <CardBody className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <BookOpenText className="mb-2 text-action" aria-hidden />
            <h2 className="text-2xl font-bold">{t('handover.title')}</h2>
            <p className="mt-1 text-sm text-ink-muted">{t('handover.intro')}</p>
            {packet && !edit && (
              <a
                className="mt-2 inline-block text-sm font-semibold text-action underline"
                href="#ask-handover"
              >
                {t('handover.answer')}
              </a>
            )}
          </div>
          <dl className="grid w-full grid-cols-3 gap-2 border-t border-line pt-3 sm:w-auto sm:gap-5 sm:border-0 sm:pt-0">
            {[
              ['shared', list.filter((p) => p.publishedAt).length],
              ['records', data.records.length],
              ['open', list.filter((p) => !!p.notes.checkNext).length],
            ].map(([k, n]) => (
              <div key={k} className="flex flex-col">
                <dt className="text-xs text-ink-muted">{t('handover.' + k)}</dt>
                <dd className="tabular order-first text-3xl font-semibold">{n}</dd>
              </div>
            ))}
          </dl>
        </CardBody>
      </Card>
      <Card>
        <CardHeader
          title={t('handover.history')}
          actions={
            <Button
              disabled={!!edit || change.isPending}
              icon={<PenLine className="size-4" />}
              onClick={() => start()}
            >
              {t('handover.create')}
            </Button>
          }
        />
        <CardBody className="grid gap-4">
          {notice && (
            <p role="status" className="text-sm">
              {notice}
            </p>
          )}
          {change.isError && <ErrorState error={change.error} />}
          {edit ? (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                change.mutate('save');
              }}
            >
              <p className="text-sm text-ink-muted">{t('handover.privateHelp')}</p>
              {fields.map((k) => (
                <label className="grid gap-1 font-medium" key={k}>
                  {t('handover.kinds.' + k)}
                  <textarea
                    rows={2}
                    maxLength={1600}
                    className={inputClass}
                    placeholder={t('handover.placeholders.' + k)}
                    value={edit.notes[k]}
                    onChange={(e) => setEdit({ ...edit, notes: { ...edit.notes, [k]: e.target.value } })}
                  />
                </label>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  disabled={!fields.some((k) => edit.notes[k].trim())}
                  loading={change.isPending}
                >
                  {t('handover.save')}
                </Button>
                <Button variant="secondary" disabled={change.isPending} onClick={() => setEdit(null)}>
                  {t('handover.cancel')}
                </Button>
              </div>
            </form>
          ) : packet ? (
            <>
              {list.length > 1 && (
                <label className="grid gap-1 text-sm font-medium">
                  {t('handover.choose')}
                  <select
                    className={inputClass}
                    value={packet.id}
                    onChange={(e) => {
                      setSelected(e.target.value);
                      setNotice('');
                      change.reset();
                    }}
                  >
                    {list.map((p) => (
                      <option key={p.id} value={p.id}>
                        {fmtDate(p.updatedAt)} · {p.author} ·{' '}
                        {t('handover.' + (p.publishedAt ? 'approved' : 'draft'))} ·{' '}
                        {(p.notes.checkNext || p.notes.worked || p.notes.tried).slice(0, 48)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <Badge>{t('handover.' + (packet.publishedAt ? 'approved' : 'draft'))}</Badge>
                <span className="text-sm">
                  {t('handover.writtenBy', { name: packet.author })} ·{' '}
                  {fmtDate(packet.publishedAt ?? packet.updatedAt)}
                </span>
                {packet.publishedAt && (
                  <span className="flex items-center gap-1 text-sm text-ink-muted">
                    <CheckCheck className="size-4" />
                    {t('handover.readBy')} · {packet.readers}
                  </span>
                )}
              </div>
              <dl className="grid gap-3 lg:grid-cols-3">
                {fields.map((k) => (
                  <div
                    id={'source-' + packet.id + '/' + k}
                    key={k}
                    className="min-w-0 scroll-mt-36 rounded-lg border border-line p-3"
                  >
                    <dt className="mb-1 font-semibold">{t('handover.kinds.' + k)}</dt>
                    <dd className="whitespace-pre-wrap break-words text-sm">
                      {packet.notes[k] || t('handover.missing')}
                    </dd>
                  </div>
                ))}
              </dl>
              {!packet.publishedAt && packet.mine && (
                <>
                  <p className="text-sm text-ink-muted">{t('handover.shareHelp')}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      loading={change.isPending}
                      icon={<Send className="size-4" />}
                      onClick={() => change.mutate('publish')}
                    >
                      {t('handover.publish')}
                    </Button>
                    <Button variant="secondary" disabled={change.isPending} onClick={() => start(packet)}>
                      {t('handover.edit')}
                    </Button>
                  </div>
                </>
              )}
              {packet.publishedAt && !packet.mine && (
                <div>
                  <Button
                    variant="secondary"
                    disabled={packet.read}
                    loading={change.isPending}
                    onClick={() => change.mutate('read')}
                  >
                    {t('handover.' + (packet.read ? 'acknowledged' : 'ack'))}
                  </Button>
                </div>
              )}
            </>
          ) : (
            <div>
              <p className="font-medium">{t('handover.empty')}</p>
              <p className="text-sm text-ink-muted">{t('handover.first')}</p>
            </div>
          )}
        </CardBody>
      </Card>
      {packet && !edit && (
        <>
          <HandoverChecklist packet={packet} packets={list} />
          <AskHandover
            key={packet.id + '-' + packet.version + lang}
            athleteId={athleteId}
            packetId={packet.id}
            lang={lang}
            external={data.external}
            hasHistory={list.some(
              (p) =>
                p.id !== packet.id &&
                p.publishedAt &&
                p.publishedAt <= (packet.publishedAt ?? packet.updatedAt),
            )}
            openPacket={setSelected}
          />
        </>
      )}
      <Card>
        <CardHeader title={t('handover.current')} description={t('handover.currentHelp')} />
        <CardBody className="grid gap-2">
          {data.records.length === 0 && <p>{t('handover.recordEmpty')}</p>}
          {data.records.map((s) => (
            <div
              key={s.id}
              id={'source-' + s.id}
              className="flex scroll-mt-36 flex-wrap items-center justify-between gap-2 border-b border-line py-2"
            >
              <div>
                <span className="text-xs text-ink-muted">
                  {t('handover.kinds.' + s.kind)} · {fmtDate(s.date)}
                </span>
                <p className="break-words text-sm font-medium">{s.text}</p>
              </div>
              <Link
                to={'?tab=' + (s.kind === 'goal' ? 'goals' : 'tests')}
                className="inline-flex items-center gap-1 text-sm text-action underline"
              >
                {t('handover.' + (s.kind === 'goal' ? 'openGoals' : 'openTests'))}
                <ArrowUpRight className="size-3" />
              </Link>
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}
