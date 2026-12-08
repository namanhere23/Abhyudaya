import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUp, Download, MessageCircle } from 'lucide-react';
import { roadmapFocus, type ChatContext, type ChatReply, type RoadmapFocus } from '@khel/core';
import { useSession } from '../../lib/session';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/layout/PageHeader';

interface Turn {
  question: string;
  reply: ChatReply;
  focus: RoadmapFocus;
}
export default function CompetitionChat() {
  const { me } = useSession(),
    { i18n } = useTranslation();
  return <Conversation key={[me?.user.id, me?.position.id, i18n.language].join('/')} />;
}
function Conversation() {
  const { client, me, can } = useSession(),
    { t, i18n } = useTranslation();
  const L = (k: string) => t('roadmap.' + k),
    lang = i18n.language === 'hi' ? 'hi' : 'en';
  const [turns, setTurns] = useState<Turn[]>([]),
    [input, setInput] = useState(''),
    [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(''),
    [failed, setFailed] = useState(false),
    [pdfError, setPdfError] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const locked = useRef(false),
    latest = useRef<HTMLDivElement>(null),
    field = useRef<HTMLTextAreaElement>(null);
  const last = turns.at(-1),
    personal = me?.position.role === 'athlete' || me?.position.role === 'guardian';
  useEffect(() => {
    if (turns.length) latest.current?.scrollIntoView({ block: 'start' });
  }, [turns.length]);
  async function send(value: string, context: ChatContext = last?.reply.context ?? {}) {
    const message = value.trim();
    if (!message || locked.current) return;
    locked.current = true;
    setBusy(true);
    setFailed(false);
    setPending(message);
    setInput('');
    try {
      const reply = await client.strategy.chat({ message, context, lang });
      setTurns((prev) => [...prev, { question: message, reply, focus: roadmapFocus(message) }]);
    } catch {
      setFailed(true);
      setInput(message);
    } finally {
      locked.current = false;
      setBusy(false);
      setPending('');
    }
  }
  async function download({ reply, focus }: Turn) {
    const { competitionId, custom } = reply.context;
    if ((!competitionId && !custom?.date) || !reply.report) return;
    setDownloading(true);
    setPdfError(false);
    try {
      const bytes = competitionId
        ? await client.strategy.roadmapPdf(competitionId, reply.report.target, lang, focus)
        : await client.strategy.unlistedPdf(
            { name: custom!.name, date: custom!.date! },
            reply.report.target,
            lang,
          );
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })),
        a = document.createElement('a');
      a.href = url;
      a.download = 'competition-roadmap-' + reply.report.target + '.pdf';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setPdfError(true);
    } finally {
      setDownloading(false);
    }
  }
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-5 pb-5">
      <PageHeader
        title={L('title')}
        intro={L('subtitle')}
        actions={
          can('strategy.plan') && (
            <Link
              className="text-sm font-medium text-action underline underline-offset-4"
              to="/strategy/scenarios"
            >
              {L('scenarios')}
            </Link>
          )
        }
      />
      {!turns.length && !busy && (
        <section className="grid gap-3 border-t border-line-strong pt-4">
          <h2 className="flex items-center gap-2 font-semibold">
            <MessageCircle size={18} aria-hidden />
            {L('examples')}
          </h2>
          <button
            className="w-fit max-w-full rounded-[var(--radius-input)] border border-line-input bg-surface px-4 py-2 text-start hover:bg-sunken"
            onClick={() => void send(L(personal ? 'examplePersonal' : 'exampleTeam'))}
          >
            {L(personal ? 'examplePersonal' : 'exampleTeam')}
          </button>
        </section>
      )}
      {turns.map((turn, i) => {
        const { reply, question } = turn,
          r = reply.report,
          isLast = i === turns.length - 1;
        return (
          <div key={i} ref={isLast ? latest : undefined} className="grid scroll-mt-4 gap-3">
            <p className="ml-auto max-w-[90%] whitespace-pre-wrap break-words rounded-xl bg-sunken px-4 py-3">
              <span className="sr-only">{L('you')} </span>
              {question}
            </p>
            <article className="grid min-w-0 gap-4 rounded-[var(--radius-card)] border border-line bg-surface p-4 sm:p-6">
              <p>{reply.message}</p>
              {r && (
                <>
                  <header className="grid gap-2 border-b border-line pb-4">
                    <h2 className="text-xl font-semibold">{r.title}</h2>
                    <p className="font-medium">
                      {r.competition} · {r.date}
                    </p>
                    <p className="rounded-lg bg-sunken p-3 leading-relaxed">{r.conclusion}</p>
                  </header>
                  {r.sections.map((s) => (
                    <section key={s.title} className="grid gap-2">
                      <h3 className="text-lg font-semibold">{s.title}</h3>
                      {s.text && <p>{s.text}</p>}
                      {!!s.items?.length && (
                        <ul className="grid gap-2 border-l-2 border-line pl-4">
                          {s.items.map((item, j) => (
                            <li key={j}>
                              <strong>{item.title}</strong>
                              <p className="text-ink-muted">{item.text}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  ))}
                  <div>
                    <Button
                      variant="secondary"
                      disabled={downloading}
                      onClick={() => void download(turn)}
                      icon={<Download size={16} />}
                    >
                      {L('pdf')}
                    </Button>
                  </div>
                </>
              )}
              {isLast && !!reply.choices.length && (
                <div className="flex flex-wrap gap-2">
                  {reply.choices.map((choice, i) => (
                    <button
                      key={i}
                      className="rounded-lg border border-line px-3 py-2 text-left text-sm hover:bg-sunken"
                      disabled={busy}
                      onClick={() =>
                        void send(choice.message, {
                          ...reply.context,
                          ...(choice.competitionId ? { competitionId: choice.competitionId } : {}),
                        })
                      }
                    >
                      {choice.label}
                    </button>
                  ))}
                </div>
              )}
            </article>
          </div>
        );
      })}
      {pending && <p className="ml-auto rounded-xl bg-sunken px-4 py-2">{pending}</p>}
      <div role="status" className="text-sm">
        {busy ? L('pending') : failed ? L('retry') : pdfError ? L('pdfError') : null}
      </div>
      <form
        className="grid gap-2 rounded-[var(--radius-card)] border border-line-strong bg-surface p-4 md:sticky md:bottom-2 md:z-10"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <label htmlFor="roadmap-message" className="font-semibold">
          {L('prompt')}
        </label>
        <textarea
          ref={field}
          id="roadmap-message"
          className="min-h-16 w-full rounded-[var(--radius-input)] border border-line-input bg-surface px-3 py-2 text-ink"
          value={input}
          maxLength={1200}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send(input);
            }
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button type="submit" disabled={!input.trim() || busy} icon={<ArrowUp size={16} />}>
            {L('send')}
          </Button>
          {!!turns.length && (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setTurns([]);
                setInput('');
                setFailed(false);
                setPdfError(false);
                field.current?.focus();
              }}
            >
              {L('newChat')}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
