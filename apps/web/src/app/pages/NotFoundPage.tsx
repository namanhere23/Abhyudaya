import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/ui/states';

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <EmptyState
      title={t('states.notFoundTitle')}
      action={
        <Link to="/" className="text-sm font-medium text-action hover:underline">
          {t('states.goHome')}
        </Link>
      }
    >
      {t('errors.notFound')}
    </EmptyState>
  );
}
