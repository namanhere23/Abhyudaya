import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { ReviewPeriod } from '@khel/api-client';
import { COACH_REQUEST_TYPES, type CoachRequestType } from '@khel/core';
import type { Lang } from '@khel/i18n';
import { useApp } from '../state/AppContext';
import { Badge, Button, Card, Chip, EmptyState, Field, Screen, SectionTitle, T } from '../components/ui';
import {
  latestPeriods,
  loadMyReview,
  noteFor,
  rangeText,
  requestFor,
  type MyReviewResult,
} from '../lib/coaching';
import { fmtDate, fmtTime } from '../lib/format';
import { space } from '../theme/tokens';

/**
 * The coach's own development review on the phone (P15): read-only and cached for offline reading. Context
 * notes and requests are sent online; the full dashboard, history and plans are on the web console.
 */
export function CoachReviewScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { client, store } = useApp();
  const [data, setData] = useState<MyReviewResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState<'note' | 'request' | null>(null);

  const refresh = useCallback(async () => {
    if (!store) return;
    setLoading(true);
    setError(null);
    try {
      setData(
        await loadMyReview(
          { me: () => client.coaching.me(), review: (id) => client.coaching.review(id) },
          store,
        ),
      );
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

  const review = data?.review ?? null;
  const current = latestPeriods(review);
  const offline = !!data?.offline;
  const done = async (msg: string) => {
    setForm(null);
    setMessage(msg);
    await refresh();
  };
  return (
    <Screen>
      <View style={{ gap: space.md }}>
        {offline && (
          <T size="sm" tone="subtle">
            {data?.fetchedAt
              ? t('coaching.mobile.offline', {
                  time: `${fmtDate(data.fetchedAt)} ${fmtTime(data.fetchedAt, lang)}`,
                })
              : t('coaching.mobile.offlineNever')}
          </T>
        )}
        {message && <T size="sm">{message}</T>}
        {error && <T tone="danger">{error}</T>}
        <T size="sm" tone="muted">
          {t('coaching.methodology')}
        </T>
        <SectionTitle>{t('coaching.mobile.review')}</SectionTitle>
        {data && !current.length ? (
          <EmptyState>{t('coaching.mobile.empty')}</EmptyState>
        ) : (
          current.map((p) => <PeriodCard key={`${p.periodEnd}:${p.sportId}`} p={p} />)
        )}
        {review && current.length > 0 && !current.every((p) => p.shared) && current[0]!.sharedAt && (
          <T size="sm" tone="muted">
            {t('coaching.review.notesWindow', { date: fmtDate(current[0]!.sharedAt) })}
          </T>
        )}
        <SectionTitle>{t('coaching.mobile.notes')}</SectionTitle>
        {review?.notes.length ? (
          review.notes.map((n) => (
            <Card key={n.id}>
              <T>{n.text}</T>
              <T size="sm" tone="muted">
                {fmtDate(n.createdAt)}
              </T>
            </Card>
          ))
        ) : (
          <T size="sm" tone="muted">
            {t('coaching.notes.empty')}
          </T>
        )}
        {review &&
          (form === 'note' ? (
            <NoteCard
              coachId={review.coachId}
              periodEnd={current[0]?.periodEnd ?? null}
              offline={offline}
              onCancel={() => setForm(null)}
              onSent={() => done(t('coaching.mobile.saved'))}
            />
          ) : form === 'request' ? (
            <RequestCard
              coachId={review.coachId}
              offline={offline}
              onCancel={() => setForm(null)}
              onSent={() => done(t('coaching.mobile.sent'))}
            />
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              <Button
                label={t('coaching.mobile.addNote')}
                disabled={offline}
                onPress={() => setForm('note')}
              />
              <Button
                variant="ghost"
                label={t('coaching.mobile.request')}
                disabled={offline}
                onPress={() => setForm('request')}
              />
            </View>
          ))}
        <Button
          variant="ghost"
          label={t('coaching.mobile.refresh')}
          loading={loading}
          onPress={() => void refresh()}
        />
      </View>
    </Screen>
  );
}

function PeriodCard({ p }: { p: ReviewPeriod }) {
  const { t, i18n } = useTranslation();
  const hi = i18n.language === 'hi';
  const sport = (hi && p.sportNameHi) || p.sportName || '—';
  const index = rangeText(p.index);
  const summary = rangeText(p.descriptive);
  return (
    <Card>
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
          <T weight="700">{sport}</T>
          <Badge label={t(`coaching.category.${p.index?.category ?? 'insufficient'}`)} />
        </View>
        <T size="sm" tone="muted">
          {`${t('coaching.review.period', { date: fmtDate(p.periodEnd) })} · ${t('coaching.review.athletesWithProgress', { n: p.nAthletes })}`}
        </T>
        {index && summary ? (
          <>
            <T size="sm">{`${t('coaching.review.summary')}: ${summary}`}</T>
            <T size="sm">{`${t('coaching.review.index')}: ${index}`}</T>
            {p.index?.probabilityAbove !== null && p.index?.probabilityAbove !== undefined && (
              <T size="sm" tone="muted">
                {t('coaching.review.probability', { p: Math.round(p.index.probabilityAbove * 100) })}
              </T>
            )}
            {p.index?.influenceFlipped && (
              <T size="sm" tone="muted">
                {t('coaching.review.influence')}
              </T>
            )}
          </>
        ) : (
          p.insufficientReasons.map((r) => (
            <T key={r} size="sm" tone="muted">
              {t(`coaching.review.hidden.${r}`)}
            </T>
          ))
        )}
      </View>
    </Card>
  );
}

function NoteCard({
  coachId,
  periodEnd,
  offline,
  onCancel,
  onSent,
}: {
  coachId: string;
  periodEnd: string | null;
  offline: boolean;
  onCancel: () => void;
  onSent: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const { client } = useApp();
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    const v = noteFor(text, periodEnd);
    if (!v.ok) return setInvalid(true);
    setBusy(true);
    setError(null);
    try {
      await client.coaching.addNote(coachId, v.body);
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
        <Field
          label={t('coaching.notes.label')}
          hint={t('coaching.notes.hint')}
          error={invalid ? t('coaching.mobile.noteTooShort') : null}
          value={text}
          onChangeText={(v) => {
            setText(v);
            setInvalid(false);
          }}
          multiline
          maxLength={2000}
        />
        {error && <T tone="danger">{error}</T>}
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button
            label={t('coaching.notes.add')}
            loading={busy}
            disabled={offline}
            onPress={() => void send()}
          />
          <Button variant="ghost" label={t('coaching.mobile.cancel')} onPress={onCancel} />
        </View>
      </View>
    </Card>
  );
}

function RequestCard({
  coachId,
  offline,
  onCancel,
  onSent,
}: {
  coachId: string;
  offline: boolean;
  onCancel: () => void;
  onSent: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const { client } = useApp();
  const [type, setType] = useState<CoachRequestType>('equipment');
  const [justification, setJustification] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    const v = requestFor(type, justification);
    if (!v.ok) return setInvalid(true);
    setBusy(true);
    setError(null);
    try {
      await client.coaching.requests.create(coachId, v.body);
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
        <T weight="700">{t('coaching.requests.new')}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {COACH_REQUEST_TYPES.map((x) => (
            <Chip
              key={x}
              label={t(`coaching.request.type.${x}`)}
              selected={type === x}
              onPress={() => setType(x)}
            />
          ))}
        </View>
        <Field
          label={t('coaching.requests.justification')}
          hint={t('coaching.requests.justificationHint')}
          error={invalid ? t('coaching.mobile.justificationTooShort') : null}
          value={justification}
          onChangeText={(v) => {
            setJustification(v);
            setInvalid(false);
          }}
          multiline
          maxLength={2000}
        />
        {error && <T tone="danger">{error}</T>}
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button
            label={t('coaching.requests.send')}
            loading={busy}
            disabled={offline}
            onPress={() => void send()}
          />
          <Button variant="ghost" label={t('coaching.mobile.cancel')} onPress={onCancel} />
        </View>
      </View>
    </Card>
  );
}
