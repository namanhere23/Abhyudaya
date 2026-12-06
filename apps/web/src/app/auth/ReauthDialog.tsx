import { useTranslation } from 'react-i18next';
import { Dialog } from '../../components/ui/overlays';
import { Tabs } from '../../components/ui/Tabs';
import { useSession } from '../../lib/session';
import { OtpSignIn, PasswordSignIn } from './forms';

/**
 * The session expired while the user was working. The page underneath stays mounted, so unsaved input is
 * kept; signing in again closes this dialog and the user carries on.
 */
export function ReauthDialog() {
  const { t } = useTranslation();
  const { expired, clearExpired, signOut } = useSession();
  return (
    <Dialog
      open={expired}
      onOpenChange={(o) => {
        if (!o) void signOut().then(clearExpired);
      }}
      title={t('authx.reauthTitle')}
      description={t('auth.sessionExpired')}
    >
      <Tabs
        label={t('authx.reauthTitle')}
        items={[
          { value: 'otp', label: t('auth.coachSignIn'), content: <OtpSignIn onDone={clearExpired} /> },
          {
            value: 'password',
            label: t('auth.officialSignIn'),
            content: <PasswordSignIn onDone={clearExpired} />,
          },
        ]}
      />
    </Dialog>
  );
}
