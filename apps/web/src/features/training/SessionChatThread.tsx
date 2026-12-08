import { Fragment, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageCircle } from 'lucide-react';
import { Button } from '../../components/ui/Button';

type Props = {
  turns: { coach: string; assistant: string }[];
  question: string | null;
  choices: { label: string; value: string }[];
  disabled: boolean;
  reply: (text: string) => void;
};

export function SessionChatThread({ turns, question, choices, disabled, reply }: Props) {
  const { t } = useTranslation();
  const history = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = history.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [turns.length]);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div
        ref={history}
        role="log"
        tabIndex={0}
        aria-live="off"
        aria-label={t('training.voice.chatUi.history')}
        className="flex max-h-56 flex-col gap-2 overflow-y-auto overscroll-contain rounded-[var(--radius-input)] border border-line bg-sunken p-2.5 text-sm"
      >
        {turns.map((turn, index) => (
          <Fragment key={index}>
            {turn.assistant && (
              <p className="max-w-[92%] self-start whitespace-pre-wrap break-words rounded-[var(--radius-input)] rounded-ss-sm border border-line bg-surface px-3 py-2 text-ink">
                <span className="block text-xs font-medium text-ink-muted">
                  {t('training.voice.chatUi.assistant')}
                </span>
                {turn.assistant}
              </p>
            )}
            <p className="max-w-[92%] self-end whitespace-pre-wrap break-words rounded-[var(--radius-input)] rounded-ee-sm bg-action-soft px-3 py-2 text-ink">
              <span className="block text-xs font-medium text-action">{t('training.voice.chatUi.you')}</span>
              {turn.coach}
            </p>
          </Fragment>
        ))}
      </div>
      <div className="flex flex-col gap-2 border-s-2 border-action ps-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-action">
          <MessageCircle className="size-3.5" aria-hidden />
          {t('training.voice.chatUi.assistant')}
        </div>
        <p id="session-chat-question" role="status" className="break-words text-sm font-medium text-ink">
          {question ?? t('training.voice.chatUi.ready')}
        </p>
        {choices.length > 0 && (
          <div role="group" aria-labelledby="session-chat-question" className="flex flex-wrap gap-1.5">
            {choices.map(({ label, value }) => (
              <Button
                key={value}
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-9 text-start"
                disabled={disabled}
                onClick={() => reply(value)}
              >
                {label}
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
