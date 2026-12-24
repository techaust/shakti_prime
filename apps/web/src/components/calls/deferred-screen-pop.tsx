'use client';

import type { ComponentProps } from 'react';
import { AfterPage } from '../screens/after-page';
import type { ScreenPop } from './screen-pop';

const loadScreenPop = () => import('./screen-pop').then((m) => m.ScreenPop);

/**
 * The screen-pop's code (its asking and its card) is fetched once the page has hydrated, never in
 * its first load, and draws nothing until a call rings.
 */
export function DeferredScreenPop(props: ComponentProps<typeof ScreenPop>) {
  return <AfterPage load={loadScreenPop} {...props} />;
}
