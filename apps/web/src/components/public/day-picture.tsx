import { DayLine, type DayLane, type DayMark } from '@shakti/ui/day-line';
import { getTranslations } from 'next-intl/server';

const at = (hour: number, minute = 0) => hour * 60 + minute;
/** The hour of the picture. It never moves: the picture shows a day, not this one. */
const NOW = at(11, 40);

/** Kinds of work only: no name, no record and no figure of the business. */
const LANES = [
  {
    id: 'callers',
    work: [
      { id: 'calls', from: at(9), to: at(11, 15) },
      { id: 'callbacks', from: at(14, 30), to: at(17, 30) },
    ],
  },
  {
    id: 'stores',
    work: [
      { id: 'goodsIn', from: at(9), to: at(11, 30) },
      { id: 'dispatches', from: at(12, 15), to: at(15, 45) },
    ],
  },
  {
    id: 'engineers',
    work: [
      { id: 'surveys', from: at(9), to: at(11, 30) },
      { id: 'installations', from: at(12, 45), to: at(16, 45) },
    ],
  },
  {
    id: 'accounts',
    work: [
      { id: 'claims', from: at(9), to: at(11, 15) },
      { id: 'payments', from: at(12), to: at(15) },
      { id: 'tally', from: at(16), to: at(18, 45) },
    ],
  },
] as const;

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60))}:${String(minutes % 60).padStart(2, '0')}`;

/**
 * One working day on the kit's day line, for the landing page. To a screen reader it is one
 * picture with one text, since its marks are kinds of work and lead nowhere.
 */
export async function DayPicture() {
  const t = await getTranslations('landing.day');
  const lanes: DayLane[] = LANES.map((lane) => ({
    id: lane.id,
    name: t(`lanes.${lane.id}`),
    items: lane.work.map((work): DayMark => {
      const state = work.to <= NOW ? 'done' : 'next';
      return {
        id: work.id,
        text: t(`work.${work.id}`),
        from: work.from,
        to: work.to,
        state,
        stateText: t(state),
        timeText: t('time', { from: clock(work.from), to: clock(work.to) }),
      };
    }),
  }));
  return (
    <div role="img" aria-label={t('picture')}>
      <DayLine
        label={t('heading')}
        from={at(9)}
        to={at(19)}
        hours={[9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19].map((hour) => ({
          at: at(hour),
          text: t('hour', { hour: String(hour) }),
        }))}
        now={{ at: NOW, text: t('now') }}
        lanes={lanes}
        emptyText=""
      />
    </div>
  );
}
