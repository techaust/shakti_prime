'use client';

import type { TallyReleaseDto } from '@shakti/contracts';
import { Button, Field, Input, toast, type InputProps } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useId, useState, type SyntheticEvent } from 'react';
import { publishTallyRelease } from '../../actions/tally-releases';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import { ReleaseList } from './release-list';

/** The four values of a version's release page, and how each box takes them. */
const BOXES = [
  { name: 'version', maxLength: 20, inputMode: 'decimal' },
  { name: 'url', maxLength: 300, type: 'url' },
  { name: 'sha256', maxLength: 64 },
  { name: 'signature', maxLength: 88 },
] as const satisfies readonly ({ name: string } & InputProps)[];
type Box = (typeof BOXES)[number]['name'];
const FIELDS = BOXES.map((b) => b.name);
const EMPTY: Readonly<Record<Box, string>> = { version: '', url: '', sha256: '', signature: '' };

/**
 * Settings › Tally › Add a version (TC4, docs/03-roadmap-appendix/phase5.md §9.2): the four values
 * of a new version of the program that reads Tally, and the versions there are. Each office
 * computer installs it within a day, and only when its signature checks out against the key the
 * program was built with.
 */
export function TallyReleases({ releases }: { releases: readonly TallyReleaseDto[] }) {
  const t = useTranslations('tallyReleases');
  const common = useTranslations('common');
  const router = useRouter();
  const id = useId();
  const [typed, setTyped] = useState(EMPTY);
  const publish = useCommand(publishTallyRelease, 'tally:release');
  const failures = useFieldFailure(publish.failure, FIELDS);
  const changes = FIELDS.filter((name) => typed[name] !== '').length;
  const guard = useLeaveGuard(changes > 0);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (publish.pending) return;
    publish.run(typed, (published) => {
      toast.success(t('published', { version: published.version }));
      setTyped(EMPTY);
      router.refresh();
    });
  }

  return (
    <FormPage
      title={t('newHeading')}
      description={t('intro')}
      back={{ href: '/admin/integrations/tally', label: t('back') }}
      changes={changes}
      cancel={
        <Button
          variant="secondary"
          onClick={() => {
            guard.ask(() => {
              router.push('/admin/integrations/tally');
            });
          }}
        >
          {common('cancel')}
        </Button>
      }
      failure={<FailureMessage failure={failures.formFailure} />}
      save={
        <Button type="submit" form={`${id}-form`} pending={publish.pending}>
          {t('publish')}
        </Button>
      }
    >
      <form id={`${id}-form`} onSubmit={submit} noValidate className="flex flex-col gap-4">
        {BOXES.map(({ name, ...box }) => (
          <Field
            key={name}
            id={`${id}-${name}`}
            label={t(`boxes.${name}.label`)}
            helper={t(`boxes.${name}.helper`)}
            error={failures.fieldError(name)}
          >
            <Input
              {...box}
              required
              autoComplete="off"
              spellCheck={false}
              value={typed[name]}
              onChange={(e) => {
                setTyped((before) => ({ ...before, [name]: e.target.value }));
              }}
            />
          </Field>
        ))}
      </form>
      <ReleaseList releases={releases} />
      {guard.question}
    </FormPage>
  );
}
