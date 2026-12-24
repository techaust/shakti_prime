import { contentSecurityPolicy, fileUploadOrigins } from '../src/csp';
import { expect, projectName, test } from './support/fixtures';

// Where a page may draw pictures from (docs/07-security.md §8). Locally a file comes from the app
// itself, so no journey through the screens can show a fault here: this one gives a made-up page
// the header `contentSecurityPolicy()` writes for a made-up bucket and lets the browser judge it.
// Every answer comes from the test, so nothing leaves the browser.

const PAGE = 'https://policy.shaktiprime.test/pictures';
const [BUCKET = ''] = fileUploadOrigins({
  FILES_BUCKET: 'shakti-prime-journey-files',
  FILES_KMS_KEY_ID: 'journey-key',
  AWS_REGION: 'ap-south-1',
});

/** A picture of one pixel. */
const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const DRAWN = {
  'the environment’s own bucket': `${BUCKET}/files/roof.png?X-Amz-Signature=journey`,
  'the page’s own address': 'https://policy.shaktiprime.test/logo.png',
  'the page itself': `data:image/png;base64,${PIXEL}`,
};

const REFUSED = {
  'another bucket': 'https://somebody-else.s3.ap-south-1.amazonaws.com/roof.png',
  'a name that starts like the bucket':
    'https://shakti-prime-journey-files-2.s3.ap-south-1.amazonaws.com/roof.png',
  'the bucket in another region':
    'https://shakti-prime-journey-files.s3.us-east-1.amazonaws.com/roof.png',
  'the address every bucket shares':
    'https://s3.ap-south-1.amazonaws.com/shakti-prime-journey-files/roof.png',
  'any other site': 'https://pictures.test/roof.png',
};

test('a page draws pictures from its own address and its own file bucket alone', async ({
  page,
}) => {
  test.skip(projectName() !== 'desktop-light', 'the policy is the same in every project');
  const asked: string[] = [];
  const pictures = { ...DRAWN, ...REFUSED };
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    if (url === PAGE) {
      await route.fulfill({
        contentType: 'text/html; charset=utf-8',
        headers: {
          'Content-Security-Policy': contentSecurityPolicy('journey', false, undefined, [BUCKET]),
        },
        body: `<!doctype html><title>Pictures</title>${Object.entries(pictures)
          .map(([alt, src]) => `<img alt="${alt}" src="${src}">`)
          .join('')}`,
      });
      return;
    }
    asked.push(url);
    // Every address would answer with a picture: only the policy can keep one from the page.
    await route.fulfill({ contentType: 'image/png', body: Buffer.from(PIXEL, 'base64') });
  });
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    document.addEventListener('securitypolicyviolation', (event) => {
      seen.push(`${event.effectiveDirective} ${event.blockedURI}`);
    });
  });
  await page.goto(PAGE);

  for (const alt of Object.keys(DRAWN)) {
    await expect(page.getByAltText(alt, { exact: true }), alt).toHaveJSProperty('naturalWidth', 1);
  }
  for (const alt of Object.keys(REFUSED)) {
    await expect(page.getByAltText(alt, { exact: true }), alt).toHaveJSProperty('complete', true);
    await expect(page.getByAltText(alt, { exact: true }), alt).toHaveJSProperty('naturalWidth', 0);
  }
  const violations = await page.evaluate(
    () => (window as unknown as { seen: readonly string[] }).seen,
  );
  expect([...violations].sort()).toEqual(
    Object.values(REFUSED)
      .map((src) => `img-src ${src}`)
      .sort(),
  );
  // The refused ones were never asked for: no address of theirs, and nothing in it, went out.
  const own = [DRAWN['the environment’s own bucket'], DRAWN['the page’s own address']];
  expect(asked.filter((url) => !url.endsWith('/favicon.ico')).sort()).toEqual([...own].sort());
});
