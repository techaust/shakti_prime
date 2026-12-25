import { useTranslations } from 'next-intl';

/** With every company shown: which of them price from a list of their own, and how to see it. */
export function OwnLists({
  entityIds,
  companies,
}: {
  entityIds: readonly number[];
  companies: Readonly<Record<number, string>>;
}) {
  const t = useTranslations('priceMaster');
  if (entityIds.length === 0) return null;
  return (
    <p className="text-text-muted">
      {t('ownLists', {
        count: entityIds.length,
        companies: new Intl.ListFormat('en-IN').format(
          entityIds.map((id) => companies[id] ?? String(id)),
        ),
      })}
    </p>
  );
}
