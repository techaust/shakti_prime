'use client';

import type { TallyReleaseDto } from '@shakti/contracts';
import { Button, EmptyState, Field, Input, Skeleton, StatusBadge, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import { listTallyReleases, publishTallyRelease } from '../../actions/tally-releases';
import { momentValues } from '../date-time';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery } from '../screens/use-command';

const FIELDS = ['version', 'url', 'sha256', 'signature'] as const;

/**
 * Admin › Integrations › Tally's versions (TC4, docs/03-roadmap-appendix/phase5.md §9.2): the
 * connector versions published, newest first, and the form an Executive publishes a new one with,
 * from the four values on its GitHub release page, its Publish button under the fields. Each
 * office computer installs it within a day, and only when its signature checks out against the key
 * the connector was built with. While only some companies are shown the versions are read only,
 * and the note at the top of the page says why.
 */
export function TallyReleases({
  canPublish,
}: {
  /** Whether the request is for every company, which a version serves (ADR 0016). */
  canPublish: boolean;
}) {
  const t = useTranslations('tallyReleases');
  const id = useId();
  const { load, failure } = useQuery<TallyReleaseDto[]>();
  const [releases, setReleases] = useState<TallyReleaseDto[] | undefined>();
  const publish = useCommand(publishTallyRelease, 'tally:release');
  const failures = useFieldFailure(publish.failure, FIELDS);

  // Only the latest read lands, so a list read before a change never covers the change after it.
  const reads = useRef(0);
  const reload = useCallback(() => {
    const read = ++reads.current;
    load(
      () => listTallyReleases(),
      (list) => {
        if (read === reads.current) setReleases(list);
      },
    );
  }, [load]);

  useEffect(() => {
    reload();
  }, [reload]);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (publish.pending) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    publish.run(
      {
        version: formText(data, 'version'),
        url: formText(data, 'url'),
        sha256: formText(data, 'sha256'),
        signature: formText(data, 'signature'),
      },
      (published) => {
        toast.success(t('published', { version: published.version }));
        form.reset();
        reload();
      },
    );
  }

  return (
    <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-4">
      <h2 id={`${id}-heading`} className="text-h2">
        {t('heading')}
      </h2>
      <p className="text-text-muted text-sm">{t('intro')}</p>
      {releases === undefined ? (
        failure === undefined ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <FailureMessage failure={failure} />
        )
      ) : releases.length === 0 ? (
        <EmptyState message={t('none')} />
      ) : (
        <ul className="divide-border flex flex-col divide-y" aria-label={t('listLabel')}>
          {releases.map((r, index) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <span className="flex flex-col">
                <span className="font-semibold" data-dynamic>
                  {t('version', { version: r.version })}
                </span>
                <span className="text-text-muted text-sm">
                  {t.rich('publishedOn', {
                    ...momentValues(r.publishedAt),
                    who: r.publishedBy ?? t('someone'),
                  })}
                </span>
              </span>
              {index === 0 ? <StatusBadge tone="success">{t('latest')}</StatusBadge> : null}
            </li>
          ))}
        </ul>
      )}
      {canPublish ? (
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <h3 className="text-h3">{t('newHeading')}</h3>
          <p className="text-text-muted text-sm">{t('newIntro')}</p>
          <Field
            id={`${id}-version`}
            label={t('versionLabel')}
            helper={t('versionHelper')}
            error={failures.fieldError('version')}
          >
            <Input name="version" required maxLength={20} autoComplete="off" inputMode="decimal" />
          </Field>
          <Field id={`${id}-url`} label={t('url')} error={failures.fieldError('url')}>
            <Input name="url" type="url" required maxLength={300} autoComplete="off" />
          </Field>
          <Field id={`${id}-sha256`} label={t('sha256')} error={failures.fieldError('sha256')}>
            <Input name="sha256" required maxLength={64} autoComplete="off" spellCheck={false} />
          </Field>
          <Field
            id={`${id}-signature`}
            label={t('signature')}
            helper={t('signatureHelper')}
            error={failures.fieldError('signature')}
          >
            <Input name="signature" required maxLength={88} autoComplete="off" spellCheck={false} />
          </Field>
          {/* The whole form's action, in its own row under the fields (design system §6). */}
          <div>
            <Button type="submit" pending={publish.pending}>
              {t('publish')}
            </Button>
          </div>
          <FailureMessage failure={failures.formFailure} />
        </form>
      ) : null}
    </section>
  );
}
