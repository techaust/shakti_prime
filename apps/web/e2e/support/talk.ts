import type { Page } from '@playwright/test';
import { expect } from './fixtures';

/** Answers the recording question of a talk, on the words a person presses. */
export async function answerRecording(
  page: Page,
  answer: 'Yes, keep it' | 'No recording',
): Promise<void> {
  await page.getByText(answer, { exact: true }).click();
  await expect(page.getByRole('radio', { name: answer })).toBeChecked();
}
