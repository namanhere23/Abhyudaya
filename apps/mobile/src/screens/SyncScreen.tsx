import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CircleCheck, RefreshCw } from 'lucide-react-native';
import type { Lang } from '@khel/i18n';
import { useApp, useLive } from '../state/AppContext';
import { Badge, Button, Card, EmptyState, Score, Screen, SectionTitle, T } from '../components/ui';
import { fmtDate, fmtTime } from '../lib/format';
import { space } from '../theme/tokens';

const KNOWN_CODES = ['invalid', 'not_found', 'not_in_squad', 'implausible', 'forbidden', 'version_mismatch'];

/** Sync details: what is waiting, when it last worked, and every change the server refused. */
export function SyncScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { status, store, syncNow, nextSyncAt, online } = useApp();
  const problems = useLive((s) => s.problems(), []);
  const [busy, setBusy] = useState(false);
  const last = status?.lastSyncedAt;
  const phaseLine =
    status?.phase === 'error'
      ? t('mobile.sync.failed', { message: status.error ?? '' })
      : status?.phase === 'signed_out'
        ? t('mobile.sync.signedOut')
        : !online || status?.phase === 'offline'
          ? t('mobile.sync.offline')
          : null;

  return (
    <Screen>
      <Card variant="hero">
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
          <Score>{status?.counts.pending ?? 0}</Score>
          <T tone="muted" style={{ paddingBottom: 6 }}>
            {t('mobile.sync.waiting', { count: status?.counts.pending ?? 0 })}
          </T>
        </View>
        <T tone="muted">
          {last
            ? t('mobile.sync.lastSynced', { time: `${fmtDate(last)} ${fmtTime(last, lang)}` })
            : t('mobile.sync.neverSynced')}
        </T>
        {phaseLine ? <T tone="danger">{phaseLine}</T> : null}
        {nextSyncAt && status?.phase !== 'syncing' ? (
          <T size="sm" tone="subtle">
            {t('mobile.sync.nextTry', { time: fmtTime(new Date(nextSyncAt).toISOString(), lang) })}
          </T>
        ) : null}
        <Button
          icon={RefreshCw}
          label={t('mobile.sync.syncNow')}
          loading={busy || status?.phase === 'syncing'}
          onPress={async () => {
            setBusy(true);
            await syncNow();
            setBusy(false);
          }}
        />
      </Card>

      <SectionTitle>{t('mobile.sync.problems')}</SectionTitle>
      {problems?.length ? (
        problems.map((p) => (
          <Card key={p.clientId}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
              <T weight="600">{t(`mobile.sync.entity_${p.entity}`)}</T>
              <Badge
                tone={p.state === 'conflict' ? 'watch' : 'critical'}
                label={t(`mobile.sync.code_${KNOWN_CODES.includes(p.code ?? '') ? p.code : 'other'}`)}
              />
            </View>
            <T size="sm" tone="muted">
              {p.state === 'conflict' ? t('mobile.sync.conflictExplain') : t('mobile.sync.rejectedExplain')}
            </T>
            {p.message ? <T size="sm">{p.message}</T> : null}
            {p.errors?.map((e) => (
              <T key={e.path} size="sm" tone="danger">
                {e.path}: {e.message}
              </T>
            ))}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {p.state === 'conflict' ? (
                <Button label={t('mobile.sync.dismiss')} onPress={() => void store?.dismiss(p.clientId)} />
              ) : (
                <>
                  <Button
                    label={t('mobile.sync.retry')}
                    onPress={async () => {
                      await store?.retry(p.clientId);
                      await syncNow();
                    }}
                  />
                  <Button
                    variant="secondary"
                    label={t('mobile.sync.discard')}
                    onPress={() => void store?.discard(p.clientId)}
                  />
                </>
              )}
            </View>
          </Card>
        ))
      ) : (
        <EmptyState icon={CircleCheck}>{t('mobile.sync.noProblems')}</EmptyState>
      )}
    </Screen>
  );
}
