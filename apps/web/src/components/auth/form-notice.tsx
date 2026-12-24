'use client';

import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import { useSayError } from '../../i18n/use-error-words';
import { NO_ANSWER } from './settle-form';
import { titleAndDetail } from './title-and-detail';

/**
 * What a public form has to say above its boxes, on the kit's notice band: a refusal, an outage, or
 * (`plain`) why the person is on this page. `attempt` remounts it, so a screen reader reads the
 * same sentence again after another failed try (AUDIT M50); an unexpected failure also shows the
 * reference the person reads to support.
 */
export function FormNotice({
  errorKey,
  reference,
  id,
  attempt = 0,
  tone = 'failed',
}: {
  errorKey: string | undefined;
  reference?: string | undefined;
  /** What the box with the focus names as its description. */
  id: string;
  attempt?: number;
  tone?: 'failed' | 'plain';
}) {
  const sayError = useSayError();
  const check = useTranslations('auth.check');
  const app = useTranslations('app');
  if (errorKey === undefined) return null;
  const { title, detail } = titleAndDetail(
    errorKey === NO_ANSWER ? check('offline') : sayError(errorKey, reference),
  );
  return (
    <div key={attempt} id={id}>
      <NoticeBand
        tone={tone}
        title={title}
        detail={
          reference === undefined ? (
            detail
          ) : (
            <>
              {detail}
              <span className="block">{app('reference', { reference })}</span>
            </>
          )
        }
      />
    </div>
  );
}
