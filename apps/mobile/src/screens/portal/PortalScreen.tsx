import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import { ApiError, NetworkError, type DprKind, type PortalAthlete, type PortalView } from '@khel/api-client';
import { CONSENT_PURPOSES, type ConsentPurpose } from '@khel/core';
import type { Lang } from '@khel/i18n';
import { useApp } from '../../state/AppContext';
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  Field,
  Row,
  Screen,
  SectionTitle,
  SwitchRow,
  T,
  LaneBar,
} from '../../components/ui';
import { fmtDate, fmtNumber, fmtTime } from '../../lib/format';
import { STATUS_TONE } from '../../lib/performance';
import { loadPortal, type PortalResult } from '../../lib/portal';
import { space } from '../../theme/tokens';
import { MobileChallenge } from '../video/MobileChallenge';

const pick = (lang: Lang, en: string | null | undefined, hi: string | null | undefined) =>
  (lang === 'hi' && hi ? hi : en) ?? '';

/**
 * The athlete and guardian portal on the phone (P19): the same view and calls as the web portal, cached so
 * the family can read the last figures offline. Guardians can withdraw a consent purpose after confirming.
 */
export function PortalScreen({ onTracker }: { onTracker?: (id: string) => void } = {}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language === 'hi' ? 'hi' : 'en') as Lang;
  const { client, store, session } = useApp();
  const [athletes, setAthletes] = useState<PortalAthlete[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [data, setData] = useState<PortalResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      client.portal
        .athletes()
        .then(setAthletes)
        .catch((e: unknown) => {
          // Offline: fall back to the athlete opened last time, from the cached view.
          if (e instanceof NetworkError) setAthletes((a) => a ?? []);
          else setError(e instanceof Error ? e.message : String(e));
        });
    }, [client]),
  );

  const current = athletes?.find((a) => a.id === chosen) ?? athletes?.[0] ?? null;
  const athleteId = current?.id ?? chosen;
  const refresh = useCallback(async () => {
    if (!store || !athleteId) return;
    setError(null);
    try {
      setData(await loadPortal((id) => client.portal.view(id), store, athleteId));
      await store.setMeta('portal_last_athlete', athleteId);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [client, store, athleteId]);

  useEffect(() => {
    if (athletes && !athletes.length && store && !chosen)
      void store.getMeta('portal_last_athlete').then((id) => id && setChosen(id));
  }, [athletes, store, chosen]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (athletes && !athletes.length && !data?.view)
    return (
      <Screen>
        <EmptyState>{t('portal.noAthletes')}</EmptyState>
      </Screen>
    );
  const v = data?.view ?? null;
  const canWithdraw = !!session?.capabilities['consent.manage'];
  return (
    <Screen>
      {athletes && athletes.length > 1 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {athletes.map((a) => (
            <Chip
              key={a.id}
              selected={a.id === current?.id}
              label={pick(lang, a.nameEn, a.nameHi)}
              onPress={() => setChosen(a.id)}
            />
          ))}
        </View>
      )}
      {data?.offline && data.fetchedAt && (
        <T size="sm" tone="subtle">
          {t('mobilePortal.offline', { when: `${fmtDate(data.fetchedAt)} ${fmtTime(data.fetchedAt, lang)}` })}
        </T>
      )}
      {error && <T tone="danger">{error}</T>}
      {v && (
        <>
          <Header v={v} lang={lang} />
          {v.gamification && (
            <Card>
              <SectionTitle>{t('portal.achievements')}</SectionTitle>
              <T weight="700" size="lg">{t('portal.xp', { xp: fmtNumber(v.gamification.xp, lang) })}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                {v.gamification.badges.map((badge) => (
                  <Badge key={badge.code} tone="good" label={pick(lang, badge.nameEn, badge.nameHi)} />
                ))}
              </View>
            </Card>
          )}
          {session?.role === 'athlete' && onTracker && (
            <Button label={t('wearable.tab')} onPress={() => onTracker(v.athlete.id)} />
          )}
          {current?.id === v.athlete.id && current.consentPurposes.includes('video') && (
            <MobileChallenge key={v.athlete.id} athleteId={v.athlete.id} portal />
          )}
          <Tests v={v} lang={lang} />
          <Goals v={v} lang={lang} />
          <Upcoming v={v} lang={lang} />
          <Summary v={v} lang={lang} />
          <Contact v={v} lang={lang} />
          {current && (
            <Consent
              athlete={current}
              hours={v.withdrawalEffectHours}
              canWithdraw={canWithdraw && !data?.offline}
              onChanged={() => client.portal.athletes().then(setAthletes)}
            />
          )}
          <RequestForm athleteId={v.athlete.id} />
        </>
      )}
    </Screen>
  );
}

function Header({ v, lang }: { v: PortalView; lang: Lang }) {
  const { t } = useTranslation();
  const a = v.athlete;
  const facts = [
    t('profile.age', { age: a.age }),
    a.sportName ? pick(lang, a.sportName, a.sportNameHi) : null,
    a.institutionName ? pick(lang, a.institutionName, a.institutionNameHi) : null,
  ].filter(Boolean);
  return (
    <Card variant="hero">
      <View style={{ gap: space.xs }}>
        <T variant="heading" role="header">
          {pick(lang, a.nameEn, a.nameHi)}
        </T>
        <T size="sm" tone="muted">
          {`${a.humanId} · ${facts.join(' · ')}`}
        </T>
        {v.status ? (
          <Badge label={t(`status.${v.status.status}`)} tone={STATUS_TONE[v.status.status]} />
        ) : (
          <T size="sm" tone="muted">
            {t('portal.statusNone')}
          </T>
        )}
        {v.wellness.enabled && (
          <T size="sm" tone="muted">
            {v.wellness.lastCheckinOn
              ? t('portal.wellnessDone', { date: fmtDate(v.wellness.lastCheckinOn) })
              : t('portal.wellnessDue')}
          </T>
        )}
      </View>
    </Card>
  );
}

function Tests({ v, lang }: { v: PortalView; lang: Lang }) {
  const { t } = useTranslation();
  if (!v.tests.length) return null;
  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle>{t('portal.tests')}</SectionTitle>
      {/* One lane per test: the fill is the percentile in the age group, the tick is the median. */}
      <Card style={{ gap: space.lg }}>
        {v.tests.map((x) => (
          <LaneBar
            key={x.testCode}
            share={x.percentile / 100}
            tick={0.5}
            label={pick(lang, x.nameEn, x.nameHi)}
            valueText={`${fmtNumber(x.value, lang, x.decimals)} ${x.unit}`}
            detail={t('portal.percentile', { p: fmtNumber(x.percentile, lang) })}
          />
        ))}
      </Card>
    </View>
  );
}

function Goals({ v, lang }: { v: PortalView; lang: Lang }) {
  const { t } = useTranslation();
  return (
    <>
      <SectionTitle>{t('portal.goals')}</SectionTitle>
      {v.nextTarget && (
        <T size="sm">
          {`${t('portal.nextTarget')}: ${t('portal.nextTargetLine', {
            title: pick(lang, v.nextTarget.titleEn, v.nextTarget.titleHi),
            date: fmtDate(v.nextTarget.dueOn),
          })}`}
        </T>
      )}
      {v.goals.length ? (
        v.goals.map((g) => (
          <Card key={g.id} style={{ gap: space.sm }}>
            {g.percent !== null ? (
              <LaneBar
                share={g.percent / 100}
                label={pick(lang, g.titleEn, g.titleHi)}
                valueText={`${fmtNumber(g.percent, lang)}%`}
                detail={t('portal.goalProgress', {
                  percent: fmtNumber(g.percent, lang),
                  date: fmtDate(g.targetDate),
                })}
              />
            ) : (
              <T weight="600">{pick(lang, g.titleEn, g.titleHi)}</T>
            )}
            {g.notes ? (
              <T size="sm" tone="muted">
                {t('portal.coachNote', { note: g.notes })}
              </T>
            ) : null}
          </Card>
        ))
      ) : (
        <T size="sm" tone="muted">
          {t('portal.noGoals')}
        </T>
      )}
    </>
  );
}

function Upcoming({ v, lang }: { v: PortalView; lang: Lang }) {
  const { t } = useTranslation();
  return (
    <>
      <SectionTitle>{t('portal.upcomingTests')}</SectionTitle>
      {!v.upcomingTests.length && !v.upcomingCompetitions.length && (
        <T size="sm" tone="muted">
          {t('portal.nothingScheduled')}
        </T>
      )}
      {v.upcomingTests.map((e) => (
        <Row
          key={e.id}
          title={e.name ?? pick(lang, e.batteryNameEn, e.batteryNameHi)}
          right={<T size="sm">{fmtDate(e.scheduledOn)}</T>}
        />
      ))}
      {v.upcomingCompetitions.map((c) => (
        <Row
          key={c.id}
          title={pick(lang, c.name, c.nameHi)}
          subtitle={t('portal.upcomingCompetitions')}
          right={<T size="sm">{fmtDate(c.startOn)}</T>}
        />
      ))}
    </>
  );
}

function Summary({ v, lang }: { v: PortalView; lang: Lang }) {
  const { t } = useTranslation();
  const s = v.summaries.find((x) => x.lang === lang) ?? v.summaries[0];
  return (
    <>
      <SectionTitle>{t('portal.summary')}</SectionTitle>
      <Card>
        <T size="sm" tone={s ? 'ink' : 'muted'}>
          {s ? s.text : t('portal.noSummary')}
        </T>
      </Card>
    </>
  );
}

function Contact({ v, lang }: { v: PortalView; lang: Lang }) {
  const { t } = useTranslation();
  const c = v.contact;
  if (!c) return null;
  const phone = c.head?.phone;
  return (
    <>
      <SectionTitle>{t('portal.contact')}</SectionTitle>
      <Card>
        <View style={{ gap: space.xs }}>
          <T weight="600">{pick(lang, c.name, c.nameHi)}</T>
          {c.head && (
            <T size="sm">
              {t('portal.contactHead', {
                title: pick(lang, c.head.title, c.head.titleHi),
                name: pick(lang, c.head.name, c.head.nameHi),
              })}
            </T>
          )}
          {phone && (
            <Button
              variant="secondary"
              label={t('portal.call', { phone })}
              onPress={() => void Linking.openURL(`tel:${phone}`)}
            />
          )}
        </View>
      </Card>
    </>
  );
}

function Consent({
  athlete,
  hours,
  canWithdraw,
  onChanged,
}: {
  athlete: PortalAthlete;
  hours: number;
  canWithdraw: boolean;
  onChanged: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const { client } = useApp();
  const label = (p: ConsentPurpose) => t(`registry.consent.purpose.${p}`);
  const ask = (p: ConsentPurpose) =>
    Alert.alert(t('portal.withdrawTitle', { purpose: label(p) }), t('portal.withdrawBody', { hours }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('portal.withdraw'),
        style: 'destructive',
        onPress: () =>
          void client.portal
            .withdrawConsent(athlete.id, [p])
            .then(() => {
              Alert.alert(t('portal.withdrawn'));
              return onChanged();
            })
            .catch((e: unknown) => Alert.alert(e instanceof Error ? e.message : String(e))),
      },
    ]);
  return (
    <>
      <SectionTitle>{t('portal.consent')}</SectionTitle>
      <T size="sm" tone="muted">
        {t('portal.consentIntro')}
      </T>
      {CONSENT_PURPOSES.map((p) => {
        const inForce = athlete.consentPurposes.includes(p);
        return inForce && canWithdraw ? (
          <SwitchRow key={p} label={label(p)} value onChange={(on) => !on && ask(p)} />
        ) : (
          <Row
            key={p}
            title={label(p)}
            right={
              <Badge
                label={inForce ? t('registry.consent.inForce') : t('registry.consent.status.withdrawn')}
                tone={inForce ? 'good' : 'none'}
              />
            }
          />
        );
      })}
    </>
  );
}

const KINDS: DprKind[] = ['correction', 'access', 'erasure', 'nomination'];

function RequestForm({ athleteId }: { athleteId: string }) {
  const { t } = useTranslation();
  const { client } = useApp();
  const [kind, setKind] = useState<DprKind>('correction');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const send = async () => {
    setBusy(true);
    setNote(null);
    try {
      const r = await client.governance.requests.file({ kind, athleteId, details: details.trim() });
      setDetails('');
      setNote(t('portal.requestShown', { ref: r.ref, date: fmtDate(r.dueAt) }));
    } catch (e) {
      setNote(
        e instanceof NetworkError
          ? t('mobilePortal.queued')
          : e instanceof ApiError
            ? (e.problem?.detail ?? e.message)
            : String(e),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <SectionTitle>{t('portal.requests')}</SectionTitle>
      <T size="sm" tone="muted">
        {t('portal.correctionHint')}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {KINDS.map((k) => (
          <Chip
            key={k}
            selected={k === kind}
            label={t(`privacy.kindLabel.${k}`)}
            onPress={() => setKind(k)}
          />
        ))}
      </View>
      <Field
        label={t('privacy.details')}
        hint={t('privacy.detailsHint')}
        multiline
        value={details}
        onChangeText={setDetails}
      />
      <Button
        label={t('privacy.submit')}
        loading={busy}
        disabled={details.trim().length < 5}
        onPress={() => void send()}
      />
      {note && <T size="sm">{note}</T>}
    </>
  );
}
