import { useTranslation } from 'react-i18next';
import type { HandoverPacket } from '@khel/core/handovers';
import { fmtDate } from '../../lib/format';

/** Missing information and changed wording are questions for the next coach to investigate. */
export function HandoverChecklist({
  packet,
  packets,
}: {
  packet: HandoverPacket;
  packets: HandoverPacket[];
}) {
  const { t } = useTranslation();
  const previous = packets.find(
    (p) => p.id !== packet.id && p.publishedAt && p.publishedAt <= (packet.publishedAt ?? packet.updatedAt),
  );
  const fields = ['worked', 'tried', 'checkNext'] as const;
  return (
    <details className="rounded-lg border border-line bg-surface p-4">
      <summary className="cursor-pointer font-semibold">{t('handover.checklist')}</summary>
      <ul className="mt-3 grid gap-3 text-sm">
        {fields.map((kind) => {
          const current = packet.notes[kind],
            earlier = previous?.notes[kind];
          if (!current)
            return (
              <li key={kind}>
                <strong>
                  {t('handover.missing')} · {t('handover.kinds.' + kind)}
                </strong>
                <p>{t('handover.follow.' + kind)}</p>
              </li>
            );
          if (previous && earlier && current.trim() !== earlier.trim())
            return (
              <li key={kind}>
                <strong>
                  {t('handover.different')} · {t('handover.kinds.' + kind)}
                </strong>
                {[previous, packet].map((p) => (
                  <p key={p.id} className="mt-1 break-words">
                    {fmtDate(p.publishedAt ?? p.updatedAt)} · {p.author} — {p.notes[kind]}
                  </p>
                ))}
              </li>
            );
          return (
            <li key={kind}>
              <strong>{t('handover.follow.' + kind)}</strong>
              <p className="mt-1 break-words">
                {fmtDate(packet.publishedAt ?? packet.updatedAt)} · {current}
              </p>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
