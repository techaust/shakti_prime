'use client';

import { BoardSkeleton } from '@shakti/ui/skeletons';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import type { BoardProps } from './board';

function Coming() {
  return <BoardSkeleton label={useTranslations('schedule')('loading')} columns={5} />;
}

const Board = dynamic(() => import('./board').then((module) => module.Board), {
  loading: Coming,
});

/** The board with its dragging, which no other view of the schedule downloads. */
export function ScheduleBoard(props: BoardProps) {
  return <Board {...props} />;
}
