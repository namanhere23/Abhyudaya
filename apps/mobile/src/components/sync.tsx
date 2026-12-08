import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { RecordSyncState } from '../offline/store';
import { useApp } from '../state/AppContext';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Badge, T } from './ui';

/**
 * The strip under the header: "Offline: 12 changes will sync" when offline, progress while syncing, and a
 * call to action when changes were refused. Silent when everything is synced.
 */
export function SyncBanner({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { status, online } = useApp();
  const pending = status?.counts.pending ?? 0;
  const problems = (status?.counts.rejected ?? 0) + (status?.counts.conflict ?? 0);
  const offline = !online || status?.phase === 'offline';

  let text: string | null = null;
  let bg = c.surfaceSunken;
  let fg = c.inkMuted;
  if (status?.phase === 'signed_out') {
    text = t('mobile.sync.signedOut');
    bg = c.insightSoft;
    fg = c.insight;
  } else if (problems > 0) {
    text = t('offline.conflict', { count: problems });
    bg = c.dangerSoft;
    fg = c.danger;
  } else if (offline) {
    text = pending ? t('offline.banner', { count: pending }) : t('offline.bannerNone');
    bg = c.insightSoft;
    fg = c.insight;
  } else if (status?.phase === 'syncing' && pending) {
    text = t('offline.syncing');
  } else if (pending) {
    text = t('mobile.sync.waiting', { count: pending });
  }
  if (!text) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLiveRegion="polite"
      accessibilityLabel={text}
      onPress={onOpen}
      style={{
        backgroundColor: bg,
        paddingHorizontal: space.lg,
        paddingVertical: space.sm,
        minHeight: 48,
        justifyContent: 'center',
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: fg }} />
        <T size="sm" weight="600" style={{ color: fg, flex: 1 }}>
          {text}
        </T>
      </View>
    </Pressable>
  );
}

/** Per-record badge: nothing when synced, so lists stay calm. */
export function SyncBadge({ state }: { state: RecordSyncState }) {
  const { t } = useTranslation();
  if (state === 'synced') return null;
  return state === 'rejected' ? (
    <Badge tone="critical" label={t('mobile.sync.badgeRejected')} />
  ) : (
    <Badge tone="watch" label={t('mobile.sync.badgePending')} />
  );
}
