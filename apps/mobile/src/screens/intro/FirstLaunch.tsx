import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  FadeIn,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { Lang } from '@khel/i18n';
import { useApp } from '../../state/AppContext';
import { kv } from '../../lib/kv';
import { haptic } from '../../lib/haptics';
import { useTheme } from '../../theme/ThemeProvider';
import { useMotionLevel } from '../../theme/motion';
import { radius, space, TOUCH, type } from '../../theme/tokens';
import { fontFor, MAX_FONT_SCALE } from '../../theme/typography';
import { Button, Chip, T, useScript } from '../../components/ui';
import { TricolourRule } from '../../components/brand';
import { DawnScene } from './DawnScene';

const SEEN_KEY = 'kp.introSeen';
const PANES = ['word', 'field', 'rise', 'language'] as const;

/** Whether this phone has seen the first launch. Unknown until storage answers (the splash stays up). */
export function useIntroSeen() {
  const [state, setState] = useState<{ loaded: boolean; seen: boolean }>({ loaded: false, seen: true });
  useEffect(() => {
    let alive = true;
    kv.get(SEEN_KEY)
      .then((v) => alive && setState({ loaded: true, seen: v === '1' }))
      .catch(() => alive && setState({ loaded: true, seen: true }));
    return () => {
      alive = false;
    };
  }, []);
  const markSeen = useCallback(() => {
    setState({ loaded: true, seen: true });
    void kv.set(SEEN_KEY, '1').catch(() => undefined);
  }, []);
  return { loaded: state.loaded, show: state.loaded && !state.seen, markSeen };
}

/**
 * First launch only (APP_REDESIGN.md §2.8). Dawn plays over the top of the screen; below it four panes
 * swipe sideways, and the sun climbs one step with each. Skip is always there; the last pane sets the
 * language before the first form is read, then hands over to sign-in.
 */
export function FirstLaunch({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { prefs, setPrefs } = useApp();
  const script = useScript();
  const level = useMotionLevel();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [screenReader, setScreenReader] = useState(false);
  const [page, setPage] = useState(0);
  const scroller = useRef<Animated.ScrollView>(null);
  const progress = useSharedValue(0);
  const textIn = useSharedValue(0);

  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then(setScreenReader);
  }, []);
  const animate = level === 'full' && !screenReader;

  // The first pane's words arrive as the sun clears the horizon (immediately when not animating).
  useEffect(() => {
    textIn.value = animate ? withDelay(1900, withTiming(1, { duration: 600 })) : 1;
  }, [animate, textIn]);
  const textStyle = useAnimatedStyle(() => ({
    opacity: textIn.value,
    transform: [{ translateY: (1 - textIn.value) * 12 }],
  }));

  const onScroll = useAnimatedScrollHandler((e) => {
    progress.value = e.contentOffset.x / Math.max(1, width);
  });

  const go = (to: number) => {
    haptic.select();
    scroller.current?.scrollTo({ x: to * width, animated: level === 'full' });
    setPage(to);
  };
  const finish = () => {
    haptic.success();
    onDone();
  };

  const sceneHeight = Math.round(Math.min(height * 0.5, width * 1.05));
  const last = page === PANES.length - 1;

  return (
    <View style={{ flex: 1, backgroundColor: c.rail }}>
      <SafeAreaView edges={['top']} style={{ zIndex: 2 }}>
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingHorizontal: space.lg,
          }}
        >
          <TricolourRule width={28} />
          <Pressable
            accessibilityRole="button"
            onPress={finish}
            hitSlop={8}
            style={({ pressed }) => ({
              minHeight: TOUCH,
              minWidth: TOUCH,
              justifyContent: 'center',
              alignItems: 'flex-end',
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              style={{ ...fontFor(script, '600'), color: c.railInk, fontSize: type.md }}
            >
              {t('mobile.intro.skip')}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>

      <View style={{ position: 'absolute', top: insets.top + 16, left: 0, right: 0 }}>
        <DawnScene
          width={width}
          height={sceneHeight}
          progress={progress}
          steps={PANES.length - 1}
          animate={animate}
          label={t('mobile.intro.sceneLabel')}
        />
      </View>

      <View style={{ flex: 1, marginTop: sceneHeight - 32 }}>
        <Animated.ScrollView
          ref={scroller}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={16}
          onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width)))}
          style={{ flex: 1 }}
        >
          {PANES.map((id, i) => (
            <Animated.ScrollView
              key={id}
              style={{ width }}
              contentContainerStyle={{
                paddingHorizontal: space.xl,
                paddingTop: space.xl,
                paddingBottom: space.lg,
              }}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
            >
              <Animated.View style={[{ gap: space.md, maxWidth: 520 }, i === 0 && textStyle]}>
                {id === 'word' ? (
                  <>
                    <Text
                      accessibilityRole="header"
                      maxFontSizeMultiplier={1.6}
                      style={{ ...fontFor('hi', '800'), color: '#ffffff', fontSize: 52, lineHeight: 76 }}
                    >
                      {t('mobile.intro.word')}
                    </Text>
                    <T variant="heading" style={{ color: c.brandGlow }}>
                      {t('mobile.intro.meaning')}
                    </T>
                    <T style={{ color: c.railInk }}>{t('mobile.intro.lede')}</T>
                  </>
                ) : (
                  <>
                    <T variant="caption" style={{ color: c.railInk }}>
                      {t('mobile.intro.step', { step: i, total: PANES.length - 1 })}
                    </T>
                    <T variant="title" role="header" style={{ color: '#ffffff' }}>
                      {t(`mobile.intro.panes.${id}.title`)}
                    </T>
                    <T style={{ color: c.railInk }}>
                      {t(`mobile.intro.panes.${id}.body`, { more: t('nav.more') })}
                    </T>
                    {id === 'language' ? (
                      <View
                        accessibilityRole="radiogroup"
                        style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}
                      >
                        {(['en', 'hi'] as Lang[]).map((l) => (
                          <Chip
                            key={l}
                            label={l === 'en' ? 'English' : 'हिन्दी'}
                            selected={prefs.language === l}
                            onPress={() => void setPrefs({ language: l })}
                          />
                        ))}
                      </View>
                    ) : null}
                  </>
                )}
              </Animated.View>
            </Animated.ScrollView>
          ))}
        </Animated.ScrollView>

        <Animated.View
          entering={animate ? FadeIn.delay(2100).duration(500) : undefined}
          style={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + space.lg, gap: space.md }}
        >
          <View
            accessible
            accessibilityLabel={t('mobile.intro.step', { step: page + 1, total: PANES.length })}
            style={{ flexDirection: 'row', gap: 6 }}
          >
            {PANES.map((id, i) => (
              <View
                key={id}
                style={{
                  height: 3,
                  flex: i === page ? 3 : 1,
                  maxWidth: i === page ? 36 : 12,
                  borderRadius: radius.pill,
                  backgroundColor: i <= page ? c.brandSaffron : 'rgba(201,212,242,0.25)',
                }}
              />
            ))}
          </View>
          <Button
            label={last ? t('mobile.intro.start') : t('mobile.intro.next')}
            variant={last ? 'sun' : 'light'}
            onPress={() => (last ? finish() : go(page + 1))}
          />
        </Animated.View>
      </View>
    </View>
  );
}
