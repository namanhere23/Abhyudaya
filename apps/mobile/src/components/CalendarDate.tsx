import { useEffect, useState } from 'react';
import { AppState, Text } from 'react-native';
import { formatDateIST } from '@khel/core/time/index';
import { useTheme } from '../theme/ThemeProvider';

export function CalendarDate({ inverse = false }: { inverse?: boolean }) {
  const { c } = useTheme();
  const [day, setDay] = useState(() => formatDateIST(new Date()));
  useEffect(() => {
    const refresh = () => setDay(formatDateIST(new Date()));
    const subscription = AppState.addEventListener('change', refresh);
    const timer = setInterval(refresh, 60_000);
    return () => {
      subscription.remove();
      clearInterval(timer);
    };
  }, []);
  return (
    <Text
      style={{
        color: inverse ? c.inkInverse : c.inkMuted,
        fontWeight: '600',
        fontVariant: ['tabular-nums'],
        fontSize: 12,
        marginRight: 8,
      }}
    >
      {day}
    </Text>
  );
}
