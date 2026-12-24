'use client';

import type { InboxGroup, InboxItemDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import {
  AGENT_ROLES,
  agentNameKey,
  SEGMENTS,
  TASK_KINDS,
  TEMPLATE_OCCASION_VALUES,
} from '../../screens/contract-values';
import { isOneOf } from '../../screens/customers';
import { DOCUMENT_REQUIREMENT_KEYS, DOCUMENT_STEPS } from '../../screens/document-values';
import { groupOf, kindOf } from '../../screens/inbox';

type Summary = InboxItemDto['summary'][number];

/** What the inbox says of an item, from its facts: the list, the item and its question use these. */
export function useInboxWords() {
  const t = useTranslations('agentInbox');
  const names = useTranslations('agents.names');
  const occasions = useTranslations('agents.inbox.occasion');
  const segments = useTranslations('activity.values.segment');
  const tasks = useTranslations('customers.tasks.kind');
  const papers = useTranslations('documents');

  const step = (key: string) => (isOneOf(DOCUMENT_STEPS, key) ? papers(`step.${key}`) : key);
  const list = (parts: readonly (string | null | undefined)[]) =>
    parts.filter((p) => p !== null && p !== undefined && p !== '').join(', ');

  /** A fact of the suggestion as people say it; one without a name the reader may know says so. */
  const said = (fact: Summary | undefined): string | null => {
    if (fact?.value == null) return null;
    if (fact.label !== undefined && fact.label !== null) return fact.label;
    if (fact.kind === 'person' || fact.kind === 'crew') return t('item.someone');
    if (fact.name === 'stepKey') return step(fact.value);
    if (fact.name === 'kind' && isOneOf(TASK_KINDS, fact.value)) return tasks(fact.value);
    if (fact.name === 'occasion' && isOneOf(TEMPLATE_OCCASION_VALUES, fact.value)) {
      return occasions(fact.value);
    }
    return fact.value;
  };
  const fact = (item: InboxItemDto, name: string) =>
    said(item.summary.find((s) => s.name === name));
  const field = (item: InboxItemDto, name: string) =>
    item.fields.find((f) => f.name === name)?.value ?? null;

  /** The late step or the step a visit is for. */
  const stepOf = (project: NonNullable<InboxItemDto['project']>) =>
    project.stepTitle ?? (project.stepKey === null ? null : step(project.stepKey));
  const missingOf = (project: NonNullable<InboxItemDto['project']>) =>
    list(
      project.missing.map((key) =>
        isOneOf(DOCUMENT_REQUIREMENT_KEYS, key) ? papers(`requirement.${key}`) : key,
      ),
    );
  const segmentOf = (item: InboxItemDto) => {
    const segment = SEGMENTS.find((s) => s === item.segment);
    return segment === undefined ? null : segments(segment);
  };

  return {
    fact,
    stepOf,
    missingOf,
    segmentOf,
    /** Whom or what it is about, as the heading of the item and of its row. */
    whom: (item: InboxItemDto): string => {
      if (item.subjectType === 'project') {
        return item.project === null
          ? t('list.noProject')
          : t('list.project', { project: item.project.projectNo });
      }
      return (
        item.subjectName ?? t(item.subjectType === 'opportunity' ? 'list.lead' : 'list.customer')
      );
    },
    /** The whole of it in a few words, which name a customer or a project: "Reply to Asha". */
    what: ({
      group,
      subjectName,
      projectNo,
      subjectType,
    }: {
      group: InboxGroup | string;
      subjectName: string | null;
      projectNo: string | null;
      subjectType: InboxItemDto['subjectType'];
    }): string => {
      const name =
        subjectType === 'project'
          ? projectNo === null
            ? t('decided.project')
            : t('decided.projectName', { project: projectNo })
          : (subjectName ?? t('decided.customer'));
      return t(`kinds.${kindOf(group)}.past`, { name });
    },
    /** The line under the name in the list: what the customer asked, or what would be done. */
    line: (item: InboxItemDto): string | null => {
      const { project } = item;
      switch (kindOf(groupOf(item))) {
        case 'reply':
          return item.answers === null
            ? field(item, 'body')
            : (item.answers.body ?? t('list.noWords'));
        case 'step':
        case 'visit':
          return project === null
            ? fact(item, 'stepKey')
            : list([
                stepOf(project),
                project.daysLate === null ? null : t('list.late', { count: project.daysLate }),
              ]);
        case 'papers':
          return project === null || project.missing.length === 0
            ? fact(item, 'stepKey')
            : missingOf(project);
        case 'task':
          return list([field(item, 'title') ?? fact(item, 'kind')]);
        case 'message':
          return fact(item, 'templateName') ?? fact(item, 'occasion');
        case 'give':
          return fact(item, 'ownerId');
        case 'same':
          return item.details?.kind === 'same_enquiry' ? t('list.leads', { count: 2 }) : null;
        case 'passed':
          return list([segmentOf(item), item.note]);
        case 'quote':
        case 'details':
        case 'other':
          return null;
      }
    },
    /** The assistant's plain name, or none for one this screen does not know. */
    agent: (item: Pick<InboxItemDto, 'agent'>): string | null => {
      const agent = AGENT_ROLES.find((a) => a === item.agent);
      return agent === undefined ? null : names(agentNameKey(agent));
    },
  };
}
