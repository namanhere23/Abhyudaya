import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../lib/session';
import { Button } from '../../components/ui/Button';

export function GoogleConnection({ id }: { id: string }) {
  const { client, me } = useSession(),
    api = client.wearables,
    qc = useQueryClient(),
    { t } = useTranslation();
  const [callback, setCallback] = useState(() => new URLSearchParams(window.location.search));
  const key = ['wearable-google-status', me?.position.id, id],
    timeline = ['wearables', me?.user.id, me?.position.id];
  const status = useQuery({
    queryKey: key,
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      const current = await api.googleStatus(id);
      if (current.due) {
        await api.googleSync(id);
        await qc.invalidateQueries({ queryKey: timeline });
      }
      return current;
    },
  });
  const action = useMutation({
    mutationFn: async (connect: boolean) => {
      if (connect) {
        const code = callback.get('code'),
          state = callback.get('state');
        if (!code || !state) {
          const url = new URL((await api.googleStart(id)).url);
          sessionStorage.setItem('wearable-oauth.' + id, url.searchParams.get('state')!);
          window.location.assign(url.toString());
          return;
        }
        if (sessionStorage.getItem('wearable-oauth.' + id) !== state)
          throw Error('Authorization belongs to another browser session');
        await api.googleFinish(id, code, state);
        sessionStorage.removeItem('wearable-oauth.' + id);
        window.history.replaceState(null, '', window.location.pathname);
        setCallback(new URLSearchParams());
      }
      await api.googleSync(id);
      await qc.invalidateQueries({ queryKey: timeline });
      await qc.invalidateQueries({ queryKey: key });
    },
  });
  return (
    <div className="flex flex-wrap items-center gap-2">
      {(!status.data?.authorized || callback.has('code')) && (
        <Button disabled={action.isPending} onClick={() => action.mutate(true)}>
          {t('wearable.' + (callback.has('code') ? 'finishGoogle' : 'google'))}
        </Button>
      )}
      {status.data?.authorized && (
        <Button disabled={action.isPending || status.isFetching} onClick={() => action.mutate(false)}>
          {t('wearable.sync')}
        </Button>
      )}
      {(status.isError || action.isError) && <p role="alert">{t('wearable.error')}</p>}
      {action.isSuccess && <p role="status">{t('wearable.saved')}</p>}
    </div>
  );
}
