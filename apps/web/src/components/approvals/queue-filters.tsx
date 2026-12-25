import { useTranslations } from 'next-intl';
import { APPROVALS_GROUPS, APPROVALS_SEARCH_LEAST } from '../../screens/approvals';
import { ListFilters } from '../shell/list-filters';

/** The search, the kind and, with several companies chosen, the company; kept in the address. */
export function QueueFilters({
  companies,
}: {
  /** The companies chosen in the top bar, when they are more than one. */
  companies: Readonly<Record<number, string>> | undefined;
}) {
  const t = useTranslations('approvals.find');
  return (
    <ListFilters
      label={t('label')}
      wraps
      search={{ param: 'q', label: t('typed'), least: APPROVALS_SEARCH_LEAST }}
      filters={[
        {
          param: 'kind',
          label: t('kind'),
          all: t('anyKind'),
          options: APPROVALS_GROUPS.map((group) => ({ value: group, label: t(`kinds.${group}`) })),
        },
        ...(companies === undefined
          ? []
          : [
              {
                param: 'company',
                label: t('company'),
                all: t('anyCompany'),
                options: Object.entries(companies).map(([value, label]) => ({ value, label })),
              },
            ]),
      ]}
    />
  );
}
