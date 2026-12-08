import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { uuidv7, type MeasurementMethod, type ReferenceTest, type ResultPayload } from '@khel/core';
import type { Lang } from '@khel/i18n';
import { useApp, useLive } from '../state/AppContext';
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
} from '../components/ui';
import { displayName, fmtNumber, todayIst } from '../lib/format';
import {
  batteryFor,
  canTest,
  feedbackSettings,
  instantFeedback,
  parseAttempts,
  previousValue,
  bestValue,
  isPersonalBest,
  resultOn,
  resultPayload,
  testsForSquad,
  type LocalResult,
} from '../lib/testday';
import { localResults, openEvents, squads, testDayAthletes, type TestDayAthleteRow } from '../offline/repos';
import { space } from '../theme/tokens';
import { haptic } from '../lib/haptics';
import { Celebration } from '../components/Celebration';

const STATUSES: ResultPayload['status'][] = ['valid', 'absent', 'injured', 'invalid'];

/**
 * Test day on the phone, fully offline (FR-ASM-02): pick a squad and test, go down the athlete queue and
 * type each athlete's attempts. Each athlete's battery is resolved from the reference pack, and instant
 * feedback uses the same core rules as the server: range, change in typical errors, percentile and the
 * exceptional flag. Results are saved on the phone and synced later.
 */
export function TestDayScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { store, afterWrite, reference } = useApp();
  const today = todayIst();
  const mySquads = useLive((s) => squads(s), []);
  const [squadId, setSquadId] = useState<string | null>(null);
  const squad = squadId ?? mySquads?.[0]?.id ?? null;
  const roster = useLive((s) => (squad ? testDayAthletes(s, squad) : Promise.resolve([])), [squad]);
  const events = useLive((s) => (squad ? openEvents(s, squad) : Promise.resolve([])), [squad]);
  const results = useLive((s) => localResults<LocalResult>(s), []);
  const [eventId, setEventId] = useState<string | null | undefined>(undefined);
  const event = eventId === undefined ? events?.[0] : events?.find((e) => e.id === eventId);
  const [testCode, setTestCode] = useState<string | null>(null);
  const [athleteId, setAthleteId] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<{ value: string; detail: string } | null>(null);
  const settings = feedbackSettings(reference);

  const tests = useMemo(
    () => (reference && roster ? testsForSquad(reference, roster, today, event?.batteryId) : []),
    [reference, roster, today, event?.batteryId],
  );
  const test = tests.find((x) => x.testCode === testCode) ?? tests[0];
  const takers = useMemo(
    () =>
      (roster ?? []).filter(
        (a) =>
          !!test &&
          !!reference &&
          batteryFor(reference.batteries, a, today, event?.batteryId)?.tests.includes(test.testCode),
      ),
    [roster, test, reference, today, event?.batteryId],
  );

  if (!mySquads) return <Screen>{null}</Screen>;
  if (!mySquads.length)
    return (
      <Screen>
        <EmptyState>{t('mobile.testDay.noSquads')}</EmptyState>
      </Screen>
    );
  if (!reference || !settings || !reference.batteries.length)
    return (
      <Screen>
        <EmptyState>{t('mobile.testDay.noTests')}</EmptyState>
      </Screen>
    );

  const done = (a: TestDayAthleteRow) =>
    test ? resultOn(results ?? [], reference.tests, a.id, test.testCode, today) : undefined;
  const athlete = takers.find((a) => a.id === athleteId);
  const next = (after: string) => takers.find((a) => a.id !== after && canTest(a) && !done(a))?.id ?? null;

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <SectionTitle>{t('mobile.testDay.squad')}</SectionTitle>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {mySquads.map((q) => (
            <Chip
              key={q.id}
              label={q.name}
              selected={q.id === squad}
              onPress={() => {
                setSquadId(q.id);
                setEventId(undefined);
                setAthleteId(null);
              }}
            />
          ))}
        </View>
        <SectionTitle>{t('mobile.testDay.event')}</SectionTitle>
        {events?.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {events.map((e) => (
              <Chip
                key={e.id}
                label={e.name ?? e.scheduledOn}
                selected={e.id === event?.id}
                onPress={() => setEventId(e.id)}
              />
            ))}
            <Chip label={t('common.none')} selected={!event} onPress={() => setEventId(null)} />
          </View>
        ) : (
          <T size="sm" tone="muted">
            {t('mobile.testDay.noEvent')}
          </T>
        )}
        <SectionTitle>{t('mobile.testDay.test')}</SectionTitle>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {tests.map((x) => (
            <Chip
              key={x.testCode}
              label={lang === 'hi' ? x.nameHi : x.nameEn}
              selected={x.testCode === test?.testCode}
              onPress={() => {
                setTestCode(x.testCode);
                setAthleteId(null);
              }}
            />
          ))}
        </View>
        {test && (
          <Card>
            <T size="sm">{lang === 'hi' ? test.protocolHi : test.protocolEn}</T>
            <T size="sm" tone="muted">
              {`${t('assessment.station.attempts', { count: test.attempts })}, ${t(`assessment.station.rule.${test.scoringRule}`)}, ${test.unit}`}
            </T>
          </Card>
        )}
        {test && athlete && (
          <Entry
            key={`${athlete.id}:${test.testCode}:${done(athlete)?.id ?? ''}`}
            test={test}
            athlete={athlete}
            saved={done(athlete)}
            previous={previousValue(
              results ?? [],
              reference.tests,
              athlete.id,
              test.testCode,
              today,
              settings.handTiming,
            )}
            best={bestValue(
              results ?? [],
              reference.tests,
              athlete.id,
              test.testCode,
              today,
              settings.handTiming,
            )}
            defaultMethod={(test.methods[0] ?? 'manual') as MeasurementMethod}
            onSave={async (payload, pb) => {
              if (!store) return;
              await store.write('result', { ...payload, eventId: event?.id ?? null });
              afterWrite();
              if (pb) {
                setCelebration({
                  value: `${pb.value} ${test.unit}`,
                  detail: t('mobile.testDay.personalBestDetail', {
                    name: displayName(athlete, lang),
                    test: lang === 'hi' ? test.nameHi : test.nameEn,
                    best: `${pb.best} ${test.unit}`,
                  }),
                });
              } else haptic.success();
              setAthleteId(next(athlete.id));
            }}
          />
        )}
        <SectionTitle>
          {`${t('mobile.testDay.athletes')} (${t('assessment.station.queueDone', {
            done: takers.filter((a) => done(a)).length,
            total: takers.length,
          })})`}
        </SectionTitle>
        {takers.map((a) => {
          const r = done(a);
          return (
            <Row
              key={a.id}
              title={displayName(a, lang)}
              subtitle={a.humanId}
              onPress={canTest(a) ? () => setAthleteId(a.id) : undefined}
              right={
                !canTest(a) ? (
                  <Badge label={t('mobile.consent.none')} tone="watch" />
                ) : r ? (
                  <Badge
                    tone={a.id === athleteId ? 'action' : 'good'}
                    label={
                      typeof r.value === 'number'
                        ? fmtNumber(r.value, lang, test?.decimals ?? 0)
                        : t(`assessment.station.resultStatus.${r.status}`)
                    }
                  />
                ) : a.id === athleteId ? (
                  <Badge tone="action" label="•" />
                ) : undefined
              }
            />
          );
        })}
      </Screen>
      {celebration ? (
        <Celebration
          title={t('mobile.testDay.personalBest')}
          value={celebration.value}
          detail={celebration.detail}
          onDone={() => setCelebration(null)}
        />
      ) : null}
    </View>
  );
}

function Entry({
  test,
  athlete,
  saved,
  previous,
  best,
  defaultMethod,
  onSave,
}: {
  test: ReferenceTest;
  athlete: TestDayAthleteRow;
  saved: LocalResult | undefined;
  previous: number | null;
  defaultMethod: MeasurementMethod;
  /** `pb` is set when a valid result beats the athlete's previous best (formatted for display). */
  onSave: (
    payload: ReturnType<typeof resultPayload>,
    pb: { value: string; best: string } | null,
  ) => Promise<void>;
  best: number | null;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { reference } = useApp();
  const settings = feedbackSettings(reference)!;
  const today = todayIst();
  const [method, setMethod] = useState<MeasurementMethod>(saved?.method ?? defaultMethod);
  const [status, setStatus] = useState<ResultPayload['status']>('valid');
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState<string[]>(() => Array.from({ length: test.attempts }, () => ''));
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const attempts = parseAttempts(typed);
  const { value, feedback } = instantFeedback({
    test,
    attempts,
    method,
    athlete,
    today,
    previous,
    reference: reference!,
    settings,
  });
  const needsReason = status === 'injured' || status === 'invalid';
  const ok =
    status === 'valid'
      ? value !== null && (!feedback?.needsConfirmation || confirmed)
      : !needsReason || reason.trim().length > 0;
  const fmt = (v: number) => fmtNumber(v, lang, test.decimals);

  const lines: string[] = [];
  if (feedback) {
    if (method === 'hand_timed' && feedback.adjustedValue !== value)
      lines.push(t('assessment.check.adjusted', { raw: fmt(value!), value: fmt(feedback.adjustedValue) }));
    if (feedback.band)
      lines.push(
        feedback.implausible
          ? t('assessment.check.outside')
          : t('assessment.check.band', {
              min: fmt(feedback.band.min),
              max: fmt(feedback.band.max),
              unit: test.unit,
            }),
      );
    if (feedback.change === null) lines.push(t('assessment.check.first'));
    else {
      const sign = feedback.change > 0 ? '+' : feedback.change < 0 ? '−' : '±';
      lines.push(
        t('assessment.check.change', {
          change: `${sign}${fmt(Math.abs(feedback.change))}`,
          unit: test.unit,
          te: feedback.changeTypicalErrors,
        }),
      );
      if (feedback.bigChange) lines.push(t('assessment.check.bigChange'));
    }
    lines.push(
      feedback.percentile === null
        ? t('assessment.check.noNorms')
        : t('assessment.check.percentile', { value: Math.round(feedback.percentile) }),
    );
    if (feedback.exceptional) lines.push(t('assessment.check.exceptional'));
  }

  return (
    <Card style={{ gap: space.md }}>
      <T weight="700">{displayName(athlete, lang)}</T>
      {saved && (
        <T size="sm" tone="muted">
          {t('assessment.station.correcting')}
        </T>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {STATUSES.map((s) => (
          <Chip
            key={s}
            label={t(`assessment.station.resultStatus.${s}`)}
            selected={s === status}
            onPress={() => setStatus(s)}
          />
        ))}
      </View>
      {test.methods.length > 1 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {test.methods.map((m) => (
            <Chip
              key={m}
              label={t(`assessment.method.${m}`)}
              selected={m === method}
              onPress={() => {
                setMethod(m as MeasurementMethod);
                setConfirmed(false);
              }}
            />
          ))}
        </View>
      )}
      {needsReason && (
        <Field label={t('assessment.station.reason')} value={reason} onChangeText={setReason} />
      )}
      {status === 'valid' && (
        <>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {typed.map((v, i) => (
              <View key={i} style={{ flex: 1 }}>
                <Field
                  label={t('assessment.station.attempt', { n: i + 1 })}
                  value={v}
                  keyboardType="decimal-pad"
                  onChangeText={(x) => {
                    setTyped((xs) => xs.map((y, j) => (j === i ? x : y)));
                    setConfirmed(false);
                  }}
                />
              </View>
            ))}
          </View>
          {value !== null && (
            <T weight="700">{t('assessment.station.counts', { value: fmt(value), unit: test.unit })}</T>
          )}
          {lines.map((l) => (
            <T key={l} size="sm" tone={feedback?.needsConfirmation ? 'danger' : 'muted'}>
              {l}
            </T>
          ))}
          {feedback?.needsConfirmation && (
            <SwitchRow label={t('assessment.check.confirm')} value={confirmed} onChange={setConfirmed} />
          )}
        </>
      )}
      <Button
        label={t('assessment.station.save')}
        disabled={!ok || busy}
        loading={busy}
        onPress={async () => {
          setBusy(true);
          try {
            const beat =
              status === 'valid' &&
              feedback &&
              !feedback.needsConfirmation &&
              isPersonalBest(feedback.adjustedValue, best, test.direction)
                ? { value: fmt(feedback.adjustedValue), best: fmt(best!) }
                : null;
            await onSave(
              resultPayload({
                id: uuidv7(),
                athleteId: athlete.id,
                test,
                eventId: null,
                attempts,
                method,
                measuredOn: today,
                status,
                statusReason: needsReason ? reason.trim() : null,
                supersedesId: saved?.id ?? null,
                confirmedOutlier: !!feedback?.needsConfirmation && confirmed,
              }),
              beat,
            );
          } finally {
            setBusy(false);
          }
        }}
      />
      <T size="sm" tone="muted">
        {t('mobile.testDay.saved')}
      </T>
    </Card>
  );
}
