import { setClocks } from './support/clock';
import { projectName, signedInAs, test } from './support/fixtures';
import { seededUsers } from './support/users';
for (const role of ['homeStore','homeStores','homeProjects','homeEngineer','homeAccounts','homeHr'] as const) {
  test.describe(role, () => {
    test.use(signedInAs(role));
    test('look', async ({ page }) => {
      await setClocks(page.context(), Date.parse(seededUsers().homeAt) - Date.now());
      await page.goto('/home');
      await page.waitForTimeout(2500);
      await page.screenshot({ path: '/tmp/claude-0/s/117499305614/scratchpad/pics/' + role + '-' + projectName() + '.png', fullPage: true });
    });
  });
}
