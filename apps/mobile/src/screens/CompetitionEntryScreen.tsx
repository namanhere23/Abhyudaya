import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MEDALS, uuidv7, type Medal } from '@khel/core';
import type { Lang } from '@khel/i18n';
import { useApp } from '../state/AppContext';
import { athletes as listAthletes, type Athlete } from '../offline/repos';
import { Button, Card, Chip, EmptyState, Field, Row, Screen, SectionTitle, T } from '../components/ui';
import {
  buildCompetitionResult,
  competitionEvents,
  entryCompetitions,
  type ResultFormError,
} from '../lib/competition';
import { displayName, fmtDate, todayIst } from '../lib/format';
import { space } from '../theme/tokens';
import { haptic } from '../lib/haptics';

const ERROR_KEY: Record<ResultFormError, string> = {
  needCompetition: 'mobile.competition.pickCompetition',
  needAthlete: 'mobile.competition.pickAthlete',
  needEvent: 'mobile.competition.pickEvent',
  needValue: 'mobile.competition.needValue',
  badNumber: 'mobile.competition.badNumber',
};

type Recent = {
  id: string;
  athleteId: string;
  eventId: string;
  performance: number | null;
  rank: number | null;
};

/**
 * Offline competition result entry (P12): pick an approved competition from the reference pack, an event of
 * its sport and an athlete on the phone, and type the performance or place. The write is queued as a
 * `competition_result` and the server checks it exactly as it checks one entered on the web.
 */
export function CompetitionEntryScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { store, reference, afterWrite } = useApp();
  const today = todayIst();
  const comps = useMemo(() => entryCompetitions(reference, today), [reference, today]);
  const [competitionId, setCompetition] = useState<string | null>(null);
  const competition = comps.find((c) => c.id === competitionId) ?? null;
  const events = useMemo(() => competitionEvents(reference, competition), [reference, competition]);
  const [eventId, setEvent] = useState<string | null>(null);
  const [ageCategory, setAge] = useState<string | null>(null);
  const [athleteId, setAthlete] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [performance, setPerformance] = useState('');
  const [rank, setRank] = useState('');
  const [medal, setMedal] = useState<Medal | null>(null);
  const [error, setError] = useState<ResultFormError | null>(null);
  const [saved, setSaved] = useState(false);
  const [roster, setRoster] = useState<Athlete[]>([]);
  const [recent, setRecent] = useState<Recent[]>([]);

  useEffect(() => {
    if (!store) return;
    const load = async () => {
      setRoster(await listAthletes(store));
      const rows = await store.list<Recent & { competitionId: string }>('competition_results');
      setRecent(
        rows
          .filter((r) => r.competitionId === competitionId)
          .slice(-10)
          .reverse(),
      );
    };
    void load();
    return store.subscribe(() => void load());
  }, [store, competitionId]);

  if (!comps.length)
    return (
      <Screen>
        <EmptyState>{t('mobile.competition.noCompetitions')}</EmptyState>
      </Screen>
    );

  const unit = events.find((e) => e.id === eventId)?.unit;
  const q = query.trim().toLowerCase();
  const matches =
    q.length >= 2
      ? roster
          .filter((a) => `${a.nameEn} ${a.nameHi ?? ''} ${a.humanId}`.toLowerCase().includes(q))
          .slice(0, 6)
      : [];
  const picked = roster.find((a) => a.id === athleteId);
  const nameOf = (id: string) => {
    const a = roster.find((x) => x.id === id);
    return a ? displayName(a, lang) : id;
  };

  async function save() {
    if (!store) return;
    const out = buildCompetitionResult(
      { competitionId, athleteId, eventId, ageCategory, performance, rank, medal },
      uuidv7(),
    );
    if (!out.ok) return setError(out.error);
    await store.write('competition_result', out.payload);
    afterWrite();
    haptic.success();
    setError(null);
    setSaved(true);
    setAthlete(null);
    setPerformance('');
    setRank('');
    setMedal(null);
  }

  return (
    <Screen>
      <T tone="muted">{t('mobile.competition.competitionsIntro')}</T>
      <SectionTitle>{t('mobile.competition.pickCompetition')}</SectionTitle>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {comps.map((c) => (
          <Chip
            key={c.id}
            label={`${(lang === 'hi' && c.nameHi) || c.name} · ${fmtDate(c.startOn)}`}
            selected={c.id === competitionId}
            onPress={() => {
              setCompetition(c.id);
              setEvent(null);
              setAge(c.ageCategories.length === 1 ? c.ageCategories[0]! : null);
            }}
          />
        ))}
      </View>

      {competition && (
        <>
          <SectionTitle>{t('mobile.competition.pickEvent')}</SectionTitle>
          <View
            accessibilityRole="radiogroup"
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
          >
            {events.map((e) => (
              <Chip
                key={e.id}
                label={lang === 'hi' ? e.nameHi : e.name}
                selected={e.id === eventId}
                onPress={() => setEvent(e.id)}
              />
            ))}
          </View>
          {competition.ageCategories.length > 1 && (
            <>
              <SectionTitle>{t('mobile.competition.ageCategory')}</SectionTitle>
              <View
                accessibilityRole="radiogroup"
                style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
              >
                {competition.ageCategories.map((a) => (
                  <Chip key={a} label={a} selected={a === ageCategory} onPress={() => setAge(a)} />
                ))}
              </View>
            </>
          )}

          <SectionTitle>{t('mobile.competition.pickAthlete')}</SectionTitle>
          {picked ? (
            <Row
              title={displayName(picked, lang)}
              subtitle={picked.humanId}
              right={
                <Button
                  variant="ghost"
                  label={t('competition.results.change')}
                  onPress={() => setAthlete(null)}
                />
              }
            />
          ) : (
            <>
              <Field label={t('competition.results.searchAthlete')} value={query} onChangeText={setQuery} />
              {matches.map((a) => (
                <Row
                  key={a.id}
                  title={displayName(a, lang)}
                  subtitle={a.humanId}
                  onPress={() => {
                    setAthlete(a.id);
                    setQuery('');
                    setSaved(false);
                  }}
                />
              ))}
            </>
          )}

          <View style={{ flexDirection: 'row', gap: space.md }}>
            <View style={{ flex: 2 }}>
              <Field
                label={t('mobile.competition.performance', { unit: unit ?? '' })}
                keyboardType="decimal-pad"
                value={performance}
                onChangeText={setPerformance}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Field
                label={t('mobile.competition.rank')}
                keyboardType="number-pad"
                value={rank}
                onChangeText={setRank}
              />
            </View>
          </View>
          <SectionTitle>{t('mobile.competition.medal')}</SectionTitle>
          <View
            accessibilityRole="radiogroup"
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
          >
            <Chip
              label={t('competition.medal.none')}
              selected={medal === null}
              onPress={() => setMedal(null)}
            />
            {MEDALS.map((m) => (
              <Chip
                key={m}
                label={t(`competition.medal.${m}`)}
                selected={medal === m}
                onPress={() => setMedal(m)}
              />
            ))}
          </View>

          {error && <T tone="danger">{t(ERROR_KEY[error])}</T>}
          {saved && !error && <T tone="muted">{t('mobile.competition.saved')}</T>}
          <Button label={t('mobile.competition.save')} onPress={() => void save()} />

          {recent.length > 0 && (
            <Card>
              <SectionTitle>{t('mobile.competition.recent')}</SectionTitle>
              {recent.map((r) => {
                const ev = events.find((e) => e.id === r.eventId);
                return (
                  <Row
                    key={r.id}
                    title={nameOf(r.athleteId)}
                    subtitle={[
                      ev ? (lang === 'hi' ? ev.nameHi : ev.name) : null,
                      r.performance !== null ? `${r.performance} ${ev?.unit ?? ''}` : null,
                      r.rank !== null ? `#${r.rank}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                );
              })}
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}
