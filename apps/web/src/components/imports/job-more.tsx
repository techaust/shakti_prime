'use client';

import { toast } from '@shakti/ui';
import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ComponentProps } from 'react';
import { discardImportJob, rollbackImportJob } from '../../actions/imports';
import { formatCount } from '../../screens/format-count';
import { useCommand } from '../screens/use-command';
import { useFailureWords } from '../procurement/failure-words';
import { IMPORTS_PATH } from './import-steps';
import { useReadAgain, type StepProps } from './job-frame';

/** One line of the menu: the page's own, or one of the two acts that ask first. */
export type JobMoreItem = MoreItem | 'discard' | 'undo';

/**
 * What else can be done with an import. Throwing it away, before anything is added, and undoing
 * it, after, each ask first and say what goes and what stays; only who may change it has them.
 */
export function JobMore({
  job,
  kind,
  may,
  items: all,
}: Pick<StepProps, 'job' | 'kind' | 'may'> & { items: readonly JobMoreItem[] }) {
  const t = useTranslations('imports');
  const shell = useTranslations('shell');
  const button = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState<'discard' | 'undo' | undefined>();
  const close = () => {
    setAsking(undefined);
  };
  const items = may === 'yes' ? all : all.filter((item) => item !== 'discard' && item !== 'undo');
  if (items.length === 0) return null;
  const props = { job, kind, onClose: close, returnFocusTo: () => [button.current] };
  return (
    <>
      <MoreMenu
        label={t('more')}
        failed={shell('moreFailed')}
        linkAs={Link as NonNullable<ComponentProps<typeof MoreMenu>['linkAs']>}
        buttonRef={button}
        items={items.map((item): MoreItem =>
          typeof item === 'string'
            ? {
                id: item,
                label: t(item === 'discard' ? 'discard.action' : 'done.rollback'),
                serious: true,
                onSelect: () => {
                  setAsking(item);
                },
              }
            : item,
        )}
      />
      {asking === 'discard' ? <DiscardQuestion {...props} /> : null}
      {asking === 'undo' ? <UndoQuestion {...props} /> : null}
    </>
  );
}

type Asked = Pick<StepProps, 'job' | 'kind'> & {
  onClose: () => void;
  returnFocusTo: () => readonly (HTMLElement | null)[];
};

function DiscardQuestion({ job, onClose, returnFocusTo }: Asked) {
  const t = useTranslations('imports.discard');
  const common = useTranslations('common');
  const words = useFailureWords();
  const router = useRouter();
  const { run, pending, failure } = useCommand(discardImportJob);
  const [gone, setGone] = useState(false);
  return (
    <Question
      open
      serious
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t('title')}
      detail={t('detail')}
      confirmLabel={t('submit')}
      keepLabel={t('keep')}
      pending={pending || gone}
      error={words(failure)}
      failed={common('openFailed')}
      returnFocusTo={returnFocusTo}
      onConfirm={() => {
        run({ entityId: job.entityId, jobId: job.id }, () => {
          setGone(true);
          toast.success(t('done', { file: job.file.name }));
          router.push(IMPORTS_PATH);
        });
      }}
    />
  );
}

/**
 * The undo says what it takes back: every lead the file added, while their customers stay, because
 * other leads may belong to them (ADR 0008); the customers a customers file added, but one a lead
 * now uses; the vendors, items, stock, serials or post offices the other kinds added.
 */
export function UndoQuestion({ job, kind, onClose, returnFocusTo }: Asked) {
  const t = useTranslations('imports.rollbackDialog');
  const common = useTranslations('common');
  const words = useFailureWords();
  const { refresh, pending: reading } = useReadAgain();
  const { run, pending, failure } = useCommand(rollbackImportJob);
  return (
    <Question
      open
      serious
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t('title')}
      detail={t('intro', { count: job.committedRows, shown: formatCount(job.committedRows), kind })}
      confirmLabel={t('submit')}
      keepLabel={t('keep')}
      pending={pending || reading}
      error={words(failure)}
      failed={common('openFailed')}
      returnFocusTo={returnFocusTo}
      onConfirm={() => {
        run({ entityId: job.entityId, jobId: job.id }, () => {
          toast.success(t('done', { file: job.file.name, kind }));
          refresh();
        });
      }}
    />
  );
}
