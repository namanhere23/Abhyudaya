import { useState } from 'react';
import { Linking } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Card, T } from '../components/ui';
import { useApp } from '../state/AppContext';

/** Open camera processing and the shared handover in the responsive console on this phone. */
export function AthleteTools({ athleteId }: { athleteId: string }) {
  const { session, online } = useApp();
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const origin = process.env.EXPO_PUBLIC_WEB_URL;
  const canFilm = Boolean(session?.capabilities['video.capture']);
  const canShare = Boolean(session?.capabilities['handover.manage']);
  if (!origin || (!canFilm && !canShare)) return null;
  const open = async (path: string) => {
    try {
      setFailed(false);
      const url = new URL(path, origin);
      if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Invalid web address');
      await Linking.openURL(url.toString());
    } catch {
      setFailed(true);
    }
  };
  return (
    <Card>
      {canFilm && (
        <Button
          variant="secondary"
          disabled={!online}
          label={t('nav.cameraDrills')}
          onPress={() => void open('/drills?athlete=' + encodeURIComponent(athleteId))}
        />
      )}
      {canShare && (
        <Button
          variant="secondary"
          disabled={!online}
          label={t('handover.title')}
          onPress={() => void open('/athletes/' + encodeURIComponent(athleteId) + '?tab=handover')}
        />
      )}
      <T size="sm" tone={failed ? 'danger' : 'muted'}>
        {t(failed ? 'mobileTools.openError' : online ? 'mobileTools.browser' : 'mobileTools.offline')}
      </T>
    </Card>
  );
}
