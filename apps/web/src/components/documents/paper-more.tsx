'use client';

import type { DocumentRequirementDto } from '@shakti/contracts';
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
import { placesAfterMove } from '../../screens/papers';
import { settle } from '../screens/settle';
import { leaveIfSignedOut } from '../screens/use-command';

/**
 * What a paper's row offers: its change, and its place in the step. A move writes the new place of
 * each paper that changes one (`documents.requirement.set`); when one of the writes fails the page
 * says so and shows the order as it then stands.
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
  const sayError = useSayError();
  const router = useRouter();
  const [pending, start] = useTransition();

  function move(by: -1 | 1) {
    if (pending) return;
    start(async () => {
      for (const { paper, position } of placesAfterMove(papers, index, by)) {
        const { entityId, flow, stepKey, requirementKey, mandatory, acceptedKinds, active } = paper;
        const change = {
          entityId,
          flow,
          stepKey,
          requirementKey,
          mandatory,
          acceptedKinds,
          active,
        };
        const answer = await settle(() =>
          setDocumentRequirement({ ...change, mode: 'change', position }, crypto.randomUUID()),
        );
        if (!answer.ok) {
          leaveIfSignedOut(answer.error);
          toast.error(sayError(answer.error, answer.reference));
          router.refresh();
          return;
        }
      }
      toast.success(t('moved', { requirement: name }));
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
        move(-1);
      },
    });
  }
  if (index < papers.length - 1) {
    items.push({
      id: 'down',
      label: t('moveDown'),
      icon: <ArrowDown aria-hidden />,
      onSelect: () => {
        move(1);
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
