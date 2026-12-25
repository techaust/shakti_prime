import { expect, type Locator, type Page } from '@playwright/test';

// The visit schedule as the journeys read it (docs/03-roadmap-appendix/phase4.md §7.2): a computer
// has the day by the hour, a phone the same visits in the order of their hours, so a journey finds
// a visit on either by whose it is and its hours.

/** A day, or the week of a day, of a company's schedule. */
export function scheduleOf(
  company: number,
  day: string,
  tab: 'day' | 'week' | 'away' | 'crews' = 'day',
  who?: 'crews',
): string {
  const narrowed = who === undefined ? '' : `&who=${who}`;
  return `/projects/schedule?company=${String(company)}&tab=${tab}&day=${day}${narrowed}`;
}

/** The visits of the day: the board on a computer, the list on a phone. */
export function visitsOf(page: Page): Locator {
  return page
    .getByRole('region', { name: 'The visits of the day' })
    .or(page.getByRole('region', { name: 'Visits in order of time' }));
}

/** The customer's visit from one hour to another. Its card opens its page. */
export function visitAt(page: Page, customer: string, from: string, to: string): Locator {
  return visitsOf(page)
    .getByRole('link')
    .filter({ hasText: customer })
    .filter({ hasText: new RegExp(`${from}(?: to )?${to}`) });
}

/** The column of an engineer or a crew on the day's board. */
export function columnOf(page: Page, name: string): Locator {
  return visitsOf(page).getByRole('region', { name: new RegExp(`^${name}, `) });
}

/** Where an hour of the board's day stands, in pixels from the top of the screen. */
async function heightOf(page: Page, time: string): Promise<number> {
  const [hour = '', minutes = '0'] = time.split(':');
  const lines = visitsOf(page);
  const at = async (label: string): Promise<number> => {
    const box = await lines.getByText(label, { exact: true }).first().boundingBox();
    if (box === null) throw new Error(`the board shows no ${label}`);
    return box.y + box.height / 2;
  };
  const [from, to] = [await at(`${hour}:00`), await at(`${String(Number(hour) + 1)}:00`)];
  return from + ((to - from) * Number(minutes)) / 60;
}

/**
 * Drags a card of the board by the mouse, so that its top comes to `time` in the column of `name`,
 * as a person does: pressed, moved in steps, let go. `held` is looked at before it is let go.
 */
export async function dragTo(
  page: Page,
  card: Locator,
  name: string,
  time: string,
  held?: () => Promise<void>,
): Promise<void> {
  // The board slides under the list beside it when it has many people: theirs comes into sight.
  await columnOf(page, name).evaluate((el) => {
    const board = el.closest<HTMLElement>('.overflow-auto');
    if (board === null) return;
    const [mine, all] = [el.getBoundingClientRect(), board.getBoundingClientRect()];
    board.scrollLeft += mine.left + mine.width / 2 - (all.left + all.width / 2);
  });
  const box = await card.boundingBox();
  const column = await columnOf(page, name).boundingBox();
  if (box === null || column === null) throw new Error('nothing to drag, or nowhere to drag it');
  const grip = { x: 24, y: 10 };
  const x = column.x + column.width / 2;
  const aim = async () => (await heightOf(page, time)) + grip.y + 1;
  await page.mouse.move(box.x + grip.x, box.y + grip.y);
  await page.mouse.down();
  await page.mouse.move(box.x + grip.x + 12, box.y + grip.y + 12, { steps: 4 });
  let y = await aim();
  await page.mouse.move(x, y, { steps: 12 });
  // The page slides while a card is held near its foot, and the hours with it: the hand follows
  // until the hour stands still.
  await expect(async () => {
    const now = await aim();
    if (now === y) return;
    y = now;
    await page.mouse.move(x, y, { steps: 2 });
    throw new Error(`${time} has moved`);
  }).toPass({ intervals: [200], timeout: 10_000 });
  await held?.();
  await page.mouse.up();
}
