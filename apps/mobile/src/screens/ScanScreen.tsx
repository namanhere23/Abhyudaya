import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useApp } from '../state/AppContext';
import { Button, Card, Field, Screen, T } from '../components/ui';
import { resolveScan, type ScanResult } from '../lib/scan';
import { radius } from '../theme/tokens';

/**
 * Scan an athlete's ID card (FR-REG-02), or type the State Athlete ID when the camera is refused or the
 * card is damaged. Resolution is local, so it works in a ground with no signal.
 */
export function ScanScreen({ onFound }: { onFound: (athleteId: string) => void }) {
  const { t } = useTranslation();
  const { store } = useApp();
  const [permission, requestPermission] = useCameraPermissions();
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<ScanResult | null>(null);
  const busy = useRef(false);

  async function resolve(text: string) {
    if (!store || busy.current) return;
    busy.current = true;
    try {
      const r = await resolveScan(store, text);
      setResult(r);
      if (r.kind === 'found') onFound(r.athleteId);
    } finally {
      // A second read of the same card within a moment is ignored rather than opening the profile twice.
      setTimeout(() => (busy.current = false), 1200);
    }
  }

  const message =
    result?.kind === 'notOnPhone'
      ? t('mobile.scan.notOnPhone', { id: result.humanId })
      : result?.kind === 'invalid'
        ? t('mobile.scan.invalid')
        : null;

  return (
    <Screen>
      {permission?.granted ? (
        <View style={{ aspectRatio: 1, borderRadius: radius.card, overflow: 'hidden' }}>
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => void resolve(data)}
            accessibilityLabel={t('mobile.scan.camera')}
          />
        </View>
      ) : (
        <Card>
          <T>
            {permission && !permission.canAskAgain
              ? t('mobile.scan.cameraBlocked')
              : t('mobile.scan.cameraWhy')}
          </T>
          {permission?.canAskAgain !== false ? (
            <Button label={t('mobile.scan.allowCamera')} onPress={() => void requestPermission()} />
          ) : null}
        </Card>
      )}
      {message ? (
        <View accessibilityLiveRegion="polite">
          <T tone="danger">{message}</T>
        </View>
      ) : null}
      <Field
        label={t('mobile.scan.typeId')}
        hint={t('mobile.scan.typeIdHint')}
        value={typed}
        onChangeText={setTyped}
        autoCapitalize="characters"
        autoCorrect={false}
        onSubmitEditing={() => void resolve(typed)}
      />
      <Button
        variant="secondary"
        label={t('mobile.scan.find')}
        onPress={() => void resolve(typed)}
        disabled={!typed.trim()}
      />
    </Screen>
  );
}
