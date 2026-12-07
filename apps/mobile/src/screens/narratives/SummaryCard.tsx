import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { Narrative } from '@khel/api-client';
import { useApp } from '../../state/AppContext';
import { Badge, Button, Card, T } from '../../components/ui';
import { fmtDate } from '../../lib/format';
import { space } from '../../theme/tokens';
import { loadNarratives, summaryToShow } from './summary';

/**
 * The athlete's approved monthly summary on the phone (FR-NAR-01, 03), labelled with its reviewer. A
 * reviewer also sees the newest draft and can approve or reject it; editing happens on the web.
 */
export function SummaryCard({ athleteId }: { athleteId: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'hi' ? 'hi' : 'en';
  const { client, store, session } = useApp();
  const reviewer = !!session?.capabilities['narratives.approve'];
  const [items, setItems] = useState<Narrative[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!store) return;
    try {
      setItems((await loadNarratives(() => client.narratives.forAthlete(athleteId), store, athleteId)).items);
    } catch {
      setItems([]);
    }
  }, [athleteId, client, store]);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  if (!items) return null;
  const { shown, draft } = summaryToShow(items, lang);
  if (!shown && !(reviewer && draft)) return null;

  async function decide(decision: 'approve' | 'reject') {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      await client.narratives.decide(draft.id, { decision });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const label = (n: Narrative) =>
    t(n.generator === 'llm' ? 'narrative.ui.aiLabel' : 'narrative.ui.templateLabel', {
      name: n.approvedBy
        ? lang === 'hi' && n.approvedBy.nameHi
          ? n.approvedBy.nameHi
          : n.approvedBy.name
        : '—',
      date: n.approvedAt ? fmtDate(n.approvedAt) : '—',
    });

  return (
    <Card>
      <T weight="600">{t('narrative.ui.title')}</T>
      {shown ? (
        <View style={{ gap: space.xs }}>
          <T>{shown.text}</T>
          <T size="xs" tone="muted">
            {label(shown)}
          </T>
        </View>
      ) : null}
      {reviewer && draft ? (
        <View style={{ gap: space.sm }}>
          <Badge label={t('narrative.ui.pending')} tone="action" />
          <T>{draft.text}</T>
          {draft.fallback ? (
            <T size="sm" tone="muted">
              {t(`narrative.ui.fallback.${draft.fallback}`)}
            </T>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <Button label={t('narrative.ui.approve')} onPress={() => void decide('approve')} loading={busy} />
            <Button
              label={t('narrative.ui.reject')}
              variant="ghost"
              onPress={() => void decide('reject')}
              disabled={busy}
            />
          </View>
          {error ? <T tone="danger">{error}</T> : null}
        </View>
      ) : null}
    </Card>
  );
}
