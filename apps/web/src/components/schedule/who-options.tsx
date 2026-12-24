import { useTranslations } from 'next-intl';

/** Who may make a visit: the company's engineers and its crews. */
export interface Assignees {
  engineers: readonly { id: string; name: string }[];
  crews: readonly { id: string; name: string }[];
}

/** The engineers and the crews of a `Select`, valued as `whoOf()` writes them. */
export function WhoOptions({ engineers, crews }: Assignees) {
  const t = useTranslations('schedule.form');
  return (
    <>
      <option value="">{t('whoChoose')}</option>
      {engineers.length === 0 ? null : (
        <optgroup label={t('engineers')}>
          {engineers.map((one) => (
            <option key={one.id} value={`e:${one.id}`}>
              {one.name}
            </option>
          ))}
        </optgroup>
      )}
      {crews.length === 0 ? null : (
        <optgroup label={t('crews')}>
          {crews.map((one) => (
            <option key={one.id} value={`c:${one.id}`}>
              {one.name}
            </option>
          ))}
        </optgroup>
      )}
    </>
  );
}
