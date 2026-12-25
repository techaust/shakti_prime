'use client';

import { CloseIcon, DoneIcon, OrdersIcon, PeopleIcon, WaitsIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { cancelProject, holdProject } from '../../actions/projects';
import { cancelSubsidy } from '../../actions/subsidy';
import { PageMore } from '../shell/page-more';
import { ActQuestion } from './act-question';
import { EndDetail, FinishQuestion, useEnd, type ActedProject } from './step-act';

type Asking = 'hold' | 'finish' | 'cancel';

/** What More offers of a project, worked out on the server from what the reader may do. */
export interface MoreOffers {
  /** The page People on the project. */
  people?: Route | undefined;
  order?: Route | undefined;
  hold: boolean;
  /** Finish it, where the band does not hold that button already. */
  finish: boolean;
  /** Cancel it: a rooftop's goes through its subsidy steps, which end with it. */
  cancel: 'project' | 'subsidy' | undefined;
}

/**
 * The header's More of a project (docs/runs/phase7/vs-projects.md, point 7): its people, its
 * order, put on hold, complete and, last behind a serious question, cancel. Nothing is offered
 * that the reader's role is refused.
 */
export function ProjectMore({ project, offers }: { project: ActedProject; offers: MoreOffers }) {
  const t = useTranslations('projects');
  const place = useRef<HTMLSpanElement>(null);
  const [asking, setAsking] = useState<Asking | undefined>();
  const items: MoreItem[] = [];
  if (offers.people !== undefined) {
    items.push({
      id: 'people',
      label: t('actions.assign'),
      icon: <PeopleIcon />,
      href: offers.people,
    });
  }
  if (offers.order !== undefined) {
    items.push({
      id: 'order',
      label: t('page.openOrder'),
      icon: <OrdersIcon />,
      href: offers.order,
    });
  }
  const ask = (id: Asking) => () => {
    setAsking(id);
  };
  if (offers.hold) {
    items.push({
      id: 'hold',
      label: t('actions.hold'),
      icon: <WaitsIcon />,
      onSelect: ask('hold'),
    });
  }
  if (offers.finish) {
    items.push({
      id: 'finish',
      label: t('waiting.button.finish'),
      icon: <DoneIcon />,
      onSelect: ask('finish'),
    });
  }
  if (offers.cancel !== undefined) {
    items.push({
      id: 'cancel',
      label: t('actions.cancel'),
      icon: <CloseIcon />,
      serious: true,
      onSelect: ask('cancel'),
    });
  }
  if (items.length === 0) return null;
  const question = {
    project,
    open: true,
    onOpenChange: (open: boolean) => {
      if (!open) setAsking(undefined);
    },
    // The menu's item that opened the question has gone by then: back to the menu's button.
    returnFocusTo: () => [place.current?.querySelector('button')],
  };
  return (
    <span ref={place} className="contents">
      <PageMore label={t('page.more', { name: project.name })} items={items} />
      {asking === 'hold' ? <HoldQuestion {...question} /> : null}
      {asking === 'finish' ? <FinishQuestion {...question} /> : null}
      {asking === 'cancel' && offers.cancel !== undefined ? (
        <CancelQuestion {...question} of={offers.cancel} />
      ) : null}
    </span>
  );
}

interface QuestionOf {
  project: ActedProject;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocusTo: () => readonly (HTMLElement | null | undefined)[];
}

function HoldQuestion({ project, ...question }: QuestionOf) {
  const t = useTranslations('projects');
  return (
    <ActQuestion
      {...question}
      action={holdProject}
      input={(reason) => ({ entityId: project.entityId, projectId: project.id, reason })}
      title={t('dialogs.holdTitle', { name: project.name })}
      detail={t('dialogs.holdIntro')}
      reason={{
        label: t('dialogs.holdReason'),
        helper: t('dialogs.reasonHelper'),
        missingText: t('dialogs.reasonMissing'),
        required: true,
        maxLength: 300,
      }}
      confirmLabel={t('dialogs.holdSubmit')}
      done={t('actions.held')}
    />
  );
}

function CancelQuestion({
  project,
  of,
  ...question
}: QuestionOf & { of: NonNullable<MoreOffers['cancel']> }) {
  const t = useTranslations('projects');
  const end = useEnd(project);
  return (
    <ActQuestion<unknown, Parameters<typeof cancelProject>[0]>
      {...question}
      action={of === 'subsidy' ? cancelSubsidy : cancelProject}
      input={(reason) => ({
        entityId: project.entityId,
        projectId: project.id,
        reason,
        seenVisits: end.seen,
      })}
      title={t('dialogs.cancelTitle', { name: project.name })}
      detail={
        <EndDetail
          words={t(of === 'subsidy' ? 'dialogs.cancelSubsidyIntro' : 'dialogs.cancelIntro')}
          end={end}
        />
      }
      reason={{
        label: t('dialogs.cancelReason'),
        helper: t('dialogs.cancelReasonHelper'),
        missingText: t('dialogs.reasonMissing'),
        required: true,
        maxLength: 300,
      }}
      serious
      confirmLabel={t('dialogs.cancelSubmit')}
      done={t('actions.cancelled')}
      waiting={end.waiting}
      onFailed={end.onFailed}
    />
  );
}
