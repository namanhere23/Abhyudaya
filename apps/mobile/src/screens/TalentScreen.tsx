import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { WatchlistEntry } from '@khel/api-client';
import type { Lang } from '@khel/i18n';
import { useApp, useLive } from '../state/AppContext';
import { athletes } from '../offline/repos';
import { Badge, Button, Card, Chip, EmptyState, Field, Screen, SectionTitle, T } from '../components/ui';
import { loadWatchlist, nominationFor, signalText, type WatchlistResult } from '../lib/talent';
import { displayName, fmtDate, fmtTime } from '../lib/format';
import { space } from '../theme/tokens';

/**
 * Talent on the phone (P14): the coach's own athletes on the watchlist, and nominating one of them with a
 * reason. The watchlist is read from the server and cached for offline reading; nominating needs a network.
 */
export function TalentScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { client, store, session } = useApp();
  const [list, setList] = useState<WatchlistResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [nominating, setNominating] = useState(false);
  const canNominate = !!session?.capabilities['talent.nominate'];

  const refresh = useCallback(async () => {
    if (!store) return;
    setLoading(true);
    setError(null);
    try {
      setList(await loadWatchlist({ watchlist: () => client.talent.watchlist() }, store));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [client, store]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const rows = list?.rows ?? [];
  return (
    <Screen>
      <View style={{ gap: space.md }}>
        <T size="sm" tone="muted">
          {t('talent.screeningAid')}
        </T>
        {list?.offline && (
          <T size="sm" tone="subtle">
            {list.fetchedAt
              ? t('talent.mobile.offlineCopy', {
                  time: `${fmtDate(list.fetchedAt)} ${fmtTime(list.fetchedAt, lang)}`,
                })
              : t('talent.mobile.offlineNever')}
          </T>
        )}
        {message && <T size="sm">{message}</T>}
        {error && <T tone="danger">{error}</T>}
        {canNominate &&
          (nominating ? (
            <NominateCard
              offline={!!list?.offline}
              onCancel={() => setNominating(false)}
              onSent={async () => {
                setNominating(false);
                setMessage(t('talent.mobile.sent'));
                await refresh();
              }}
            />
          ) : (
            <Button label={t('talent.mobile.nominate')} onPress={() => setNominating(true)} />
          ))}
        <SectionTitle>{t('talent.mobile.watchlist')}</SectionTitle>
        {list && !rows.length ? (
          <EmptyState>{t('talent.mobile.empty')}</EmptyState>
        ) : (
          rows.map((e) => <EntryCard key={e.athleteId} e={e} />)
        )}
        <Button
          variant="ghost"
          label={t('talent.mobile.refresh')}
          loading={loading}
          onPress={() => void refresh()}
        />
      </View>
    </Screen>
  );
}

function EntryCard({ e }: { e: WatchlistEntry }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const signal = signalText(e);
  const context = [
    e.relativeAgeQuarter !== null ? t('talent.relativeAge', { quarter: e.relativeAgeQuarter }) : null,
    e.maturityCategory
      ? t(`analytics.maturity.${e.maturityCategory}`, { defaultValue: e.maturityCategory })
      : null,
  ].filter(Boolean);
  return (
    <Card>
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
          <T weight="700">{displayName(e, lang)}</T>
          <T weight="700">{signal ?? t('talent.noSignal')}</T>
        </View>
        <T size="sm" tone="muted">
          {`${e.age} · ${t(`sex.${e.sex}`, { defaultValue: e.sex })}${context.length ? ` · ${context.join(' · ')}` : ''}`}
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {e.flags.map((f) => (
            <Badge key={f} label={t(`talent.flag.${f}`, { defaultValue: f })} tone="action" />
          ))}
          {e.nominations > 0 && <Badge label={t('talent.nominate.already')} />}
          {e.lastAction && <Badge label={t(`talent.action.${e.lastAction}`)} />}
        </View>
      </View>
    </Card>
  );
}

function NominateCard({
  offline,
  onCancel,
  onSent,
}: {
  offline: boolean;
  onCancel: () => void;
  onSent: () => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { client } = useApp();
  const all = useLive((s) => athletes(s), []);
  const [query, setQuery] = useState('');
  const [athleteId, setAthleteId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [field, setField] = useState<'athlete' | 'reason' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const active = (all ?? []).filter((a) => a.status === 'active');
    return (
      q
        ? active.filter((a) => `${a.nameEn} ${a.nameHi ?? ''} ${a.humanId}`.toLowerCase().includes(q))
        : active
    ).slice(0, 8);
  }, [all, query]);
  const send = async () => {
    const v = nominationFor(athleteId, reason);
    if (!v.ok) {
      setField(v.field);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await client.talent.nominations.create(v.body);
      await onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <View style={{ gap: space.sm }}>
        <T weight="700">{t('talent.mobile.nominate')}</T>
        {offline && (
          <T size="sm" tone="danger">
            {t('talent.mobile.offline')}
          </T>
        )}
        <Field
          label={t('talent.mobile.search')}
          value={query}
          onChangeText={setQuery}
          error={field === 'athlete' ? t('talent.mobile.pickFirst') : null}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {matches.map((a) => (
            <Chip
              key={a.id}
              label={displayName(a, lang)}
              selected={athleteId === a.id}
              onPress={() => {
                setAthleteId(a.id);
                setField(null);
              }}
            />
          ))}
        </View>
        <Field
          label={t('talent.nominate.reason')}
          hint={t('talent.nominate.reasonHint')}
          error={field === 'reason' ? t('talent.nominate.reasonHint') : null}
          value={reason}
          onChangeText={(v) => {
            setReason(v);
            if (field === 'reason') setField(null);
          }}
          multiline
          maxLength={1000}
        />
        {error && <T tone="danger">{error}</T>}
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button
            label={t('talent.nominate.send')}
            loading={busy}
            disabled={offline}
            onPress={() => void send()}
          />
          <Button variant="ghost" label={t('talent.mobile.cancel')} onPress={onCancel} />
        </View>
      </View>
    </Card>
  );
}
