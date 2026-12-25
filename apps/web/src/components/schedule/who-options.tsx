import { useTranslations } from 'next-intl';
import type { Assignee, Assignees } from '../../screens/schedule';

/**
 * The engineers and the crews of a `Select`, valued as `whoOf()` writes them; one who can go on no
 * new visit, and stands there because the visit is theirs, is marked.
 */
export function WhoOptions({ engineers, crews }: Assignees) {
  const t = useTranslations('schedule.form');
  const words = ({ name, gone }: Assignee) =>
    gone === undefined ? name : t(gone === 'left' ? 'whoLeft' : 'whoArchived', { name });
  return (
    <>
      <option value="">{t('whoChoose')}</option>
      {engineers.length === 0 ? null : (
        <optgroup label={t('engineers')}>
          {engineers.map((one) => (
            <option key={one.id} value={`e:${one.id}`}>
              {words(one)}
            </option>
          ))}
        </optgroup>
      )}
      {crews.length === 0 ? null : (
        <optgroup label={t('crews')}>
          {crews.map((one) => (
            <option key={one.id} value={`c:${one.id}`}>
              {words(one)}
            </option>
          ))}
        </optgroup>
      )}
    </>
  );
}
