'use client';

import type { InboxItemDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import type { TASK_KINDS, TEMPLATE_OCCASION_VALUES } from '../../screens/contract-values';
import type { DOCUMENT_REQUIREMENT_KEYS, DOCUMENT_STEPS } from '../../screens/document-values';
import { groupOf, kindOf } from '../../screens/inbox';

type Summary = InboxItemDto['summary'][number];
type One<List extends readonly string[]> = List[number];

/** What the inbox says of an item, from its facts: the list, the item and its question use these. */
export function useInboxWords() {
  const t = useTranslations('agentInbox');
  const occasions = useTranslations('agents.inbox.occasion');
  const segments = useTranslations('activity.values.segment');
  const tasks = useTranslations('customers.tasks.kind');
  const papers = useTranslations('documents');

  // The catalogue itself says whether it has a word, so the lists of values stay off the page. A
  // value it has none for, of a kind this screen does not know yet, is shown as it came.
  const step = (value: string) => {
    const key = `step.${value as One<typeof DOCUMENT_STEPS>}` as const;
    return papers.has(key) ? papers(key) : value;
  };
  const requirement = (value: string) => {
    const key = `requirement.${value as One<typeof DOCUMENT_REQUIREMENT_KEYS>}` as const;
    return papers.has(key) ? papers(key) : value;
  };
  const list = (parts: readonly (string | null | undefined)[]) =>
    parts.filter((p) => p !== null && p !== undefined && p !== '').join(', ');

  /** A fact of the suggestion as people say it; one without a name the reader may know says so. */
  const said = (fact: Summary | undefined): string | null => {
    if (fact?.value == null) return null;
    if (fact.label !== null) return fact.label;
    if (fact.kind === 'person' || fact.kind === 'crew') return t('item.someone');
    if (fact.name === 'stepKey') return step(fact.value);
    const kind = fact.value as One<typeof TASK_KINDS>;
    if (fact.name === 'kind' && tasks.has(kind)) return tasks(kind);
    const occasion = fact.value as One<typeof TEMPLATE_OCCASION_VALUES>;
    if (fact.name === 'occasion' && occasions.has(occasion)) return occasions(occasion);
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
    list(project.missing.map(requirement));
  const segmentOf = (item: InboxItemDto) => {
    const { segment } = item;
    return segment === null || !segments.has(segment) ? null : segments(segment);
  };

  /** What stands of an enquiry that was passed on: a new one is never told as one to quote for. */
  const passedSays = (item: InboxItemDto) =>
    t(
      `kinds.passed.says.${
        item.details?.kind === 'handed_lead'
          ? item.details.stands
          : item.subjectType === 'account'
            ? 'customer'
            : 'other'
      }`,
    );

  return {
    fact,
    passedSays,
    stepOf,
    missingOf,
    segmentOf,
    /** Whom or what it is about, as the heading of the item and of its row. */
    whom: (item: InboxItemDto): string => {
      if (item.subjectType === 'project') {
        return item.project === null
          ? t('list.noProject')
          : (item.project.customerName ?? t('list.project', { project: item.project.projectNo }));
      }
      return (
        item.subjectName ?? t(item.subjectType === 'opportunity' ? 'list.lead' : 'list.customer')
      );
    },
    /** The project's number, under the customer's name; none where the number is the name. */
    projectOf: ({ project }: InboxItemDto): string | null =>
      project?.customerName == null ? null : t('list.project', { project: project.projectNo }),
    /** The whole of it in a few words, which name a customer or a project: "Reply to Asha". */
    what: ({
      group,
      subjectName,
      projectNo,
      subjectType,
    }: {
      group: string;
      subjectName: string | null;
      projectNo: string | null;
      subjectType: InboxItemDto['subjectType'];
    }): string => {
      const name =
        subjectType === 'project'
          ? (subjectName ??
            (projectNo === null
              ? t('decided.project')
              : t('decided.projectName', { project: projectNo })))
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
          return passedSays(item);
        case 'quote':
        case 'details':
        case 'other':
          return null;
      }
    },
  };
}
