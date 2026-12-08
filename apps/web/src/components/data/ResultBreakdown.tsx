import { useTranslation } from 'react-i18next';
import { fmtNumber } from '../../lib/format';
import './result-breakdown.css';

/** Describe only the rows the current page actually loaded, including its active filters. */
export function ResultBreakdown({ title, labels }: { title: string; labels?: string[] }) {
  const { t } = useTranslation();
  if (!labels?.length) return null;
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  const sorted = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const entries = sorted.slice(0, 3);
  if (sorted.length > 3) {
    entries.push([t('pageHighlights.others'), sorted.slice(3).reduce((n, [, count]) => n + count, 0)]);
  }
  return (
    <figure className="result-breakdown">
      <figcaption>
        <span className="result-breakdown-count scoreboard">{fmtNumber(labels.length)}</span>
        <span>
          {title}
          <small>{t('pageHighlights.loaded')}</small>
        </span>
      </figcaption>
      <div className="result-breakdown-detail">
        <div aria-hidden className="result-breakdown-bar">
          {entries.map(([label, count], index) => (
            <span key={index} data-shade={index} title={label} style={{ flexGrow: count }} />
          ))}
        </div>
        <ul>
          {entries.map(([label, count], index) => (
            <li key={index}>
              <i aria-hidden data-shade={index} />
              {label} · {fmtNumber(count)}
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}
