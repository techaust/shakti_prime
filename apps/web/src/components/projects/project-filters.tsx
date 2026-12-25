import type { ProjectBoardPeopleDto, ProjectLaneDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { CMC_REGISTER_STATES } from '../../screens/handover';
import { PROJECT_SEGMENTS } from '../../screens/contract-values';
import { laneParam, SEARCH_LEAST, type ProjectView } from '../../screens/project-list';
import { ListFilters, type ListFilter } from '../shell/list-filters';
import { useWaitingWords } from './use-waiting-words';

/**
 * The search and the filters of a view, kept in the address. A person who sees only their own
 * projects has a short list, narrowed by the search and the kind of work alone.
 */
export function ProjectFilters({
  view,
  people,
  lanes,
  step,
  companies,
}: {
  view: ProjectView;
  people: ProjectBoardPeopleDto['people'];
  lanes: readonly ProjectLaneDto[];
  /** The step in the address, which may name no lane: a report's link gives a key alone. */
  step: string | undefined;
  /** Given when the address names one company of several chosen, so that it can be taken off. */
  companies: Readonly<Record<number, string>> | undefined;
}) {
  const t = useTranslations('projects');
  const by = useTranslations('projects.filterBy');
  const { placeName } = useWaitingWords();
  const label = t('findLabel');
  const ofCompany: ListFilter[] =
    companies === undefined
      ? []
      : [
          {
            param: 'company',
            label: by('company'),
            all: by('anyCompany'),
            options: Object.entries(companies).map(([value, name]) => ({ value, label: name })),
          },
        ];
  if (view === 'contracts') {
    return (
      <ListFilters
        label={label}
        filters={[
          {
            param: 'contracts',
            label: by('contracts'),
            all: by('dueOrEnded'),
            options: CMC_REGISTER_STATES.map((state) => ({
              value: state,
              label: t(`handover.cmc.states.${state}`),
            })),
          },
          ...ofCompany,
        ]}
      />
    );
  }
  const filters: ListFilter[] = [
    {
      param: 'segment',
      label: by('work'),
      all: by('anyWork'),
      options: PROJECT_SEGMENTS.map((value) => ({ value, label: t(`segments.${value}`) })),
    },
  ];
  if (lanes.length > 0 && (view === 'attention' || view === 'going')) {
    const laneName = (lane: ProjectLaneDto) =>
      placeName({ flow: lane.flow, step: { ...lane, number: 0, total: 0 } }) ??
      t(lane.flow === 'surya_ghar' ? 'list.stepsNotStarted' : 'list.stepsDone');
    const options = lanes.map((lane) => ({
      value: laneParam(lane),
      label:
        lane.flow === 'surya_ghar' && lane.key !== null
          ? by('rooftopStep', { step: laneName(lane) })
          : laneName(lane),
    }));
    if (step !== undefined && !options.some((option) => option.value === step)) {
      const of = lanes.find((lane) => lane.key === step);
      options.unshift({
        value: step,
        label: by('eitherStep', { step: of === undefined ? step : laneName(of) }),
      });
    }
    filters.push({ param: 'step', label: by('step'), all: by('anyStep'), options });
  }
  if (people.length > 1) {
    filters.push({
      param: 'person',
      label: by('person'),
      all: by('anyPerson'),
      options: people.map((person) => ({ value: person.id, label: person.name })),
      ofPeople: true,
    });
  }
  filters.push(...ofCompany);
  return (
    <ListFilters
      label={label}
      search={{ param: 'q', label: t('searchFor'), least: SEARCH_LEAST }}
      filters={filters}
    />
  );
}
