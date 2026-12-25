'use client';

import type { DocumentRequirementDto, DocumentRequirementKey } from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { ChangeIcon } from '@shakti/ui/icons';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition, type ComponentProps } from 'react';
import { setDocumentRequirement } from '../../actions/documents';
import { useSayError } from '../../i18n/use-error-words';
import { settle } from '../screens/settle';
import { leaveIfSignedOut, useSentWith } from '../screens/use-command';
import { useChangedWords } from '../settings-work/changed-words';

/**
 * What a paper's row offers: its change, and its place in the step. A move sends the order this
 * page shows and no rule (`documents.requirement.set`), so it never puts back a rule another person
 * changed; in an order another person changed nothing moves, and the page says who did and shows
 * the order as it stands.
 */
export function PaperMore({
  papers,
  index,
  name,
  editHref,
}: {
  /** The step's papers in their order. */
  papers: readonly DocumentRequirementDto[];
  index: number;
  name: string;
  editHref: Route;
}) {
  const t = useTranslations('documents.settings');
  const common = useTranslations('common');
  const docs = useTranslations('documents');
  const changedWords = useChangedWords((field) =>
    docs(`requirement.${field as DocumentRequirementKey}`),
  );
  const sayError = useSayError();
  const sentWith = useSentWith();
  const router = useRouter();
  const [pending, start] = useTransition();

  function move(by: 'up' | 'down') {
    const paper = papers[index];
    if (pending || paper === undefined) return;
    start(async () => {
      const { entityId, flow, stepKey, requirementKey } = paper;
      const opened = papers.map((p) => p.requirementKey);
      const answer = await settle(() =>
        setDocumentRequirement(
          { mode: 'move', entityId, flow, stepKey, requirementKey, opened, by },
          sentWith(),
        ),
      );
      if (answer.ok) toast.success(t('moved', { requirement: name }));
      else {
        leaveIfSignedOut(answer.error);
        toast.error(
          answer.changed === undefined
            ? sayError(answer.error, answer.reference)
            : changedWords(answer.changed, 'paperOrder'),
        );
      }
      router.refresh();
    });
  }

  const items: MoreItem[] = [
    { id: 'edit', label: t('edit'), icon: <ChangeIcon aria-hidden />, href: editHref },
  ];
  if (index > 0) {
    items.push({
      id: 'up',
      label: t('moveUp'),
      icon: <ArrowUp aria-hidden />,
      onSelect: () => {
        move('up');
      },
    });
  }
  if (index < papers.length - 1) {
    items.push({
      id: 'down',
      label: t('moveDown'),
      icon: <ArrowDown aria-hidden />,
      onSelect: () => {
        move('down');
      },
    });
  }
  return (
    <span aria-busy={pending || undefined}>
      <MoreMenu
        label={common('rowActions', { name })}
        items={items}
        failed={common('openFailed')}
        linkAs={Link as NonNullable<ComponentProps<typeof MoreMenu>['linkAs']>}
      />
    </span>
  );
}
