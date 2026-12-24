import { describe, expect, it } from 'vitest';
import config from '../next.config';

// The response headers every route carries (docs/07-security.md §2), as the build is given them.

async function headerOf(name: string): Promise<string | undefined> {
  const rules = (await config.headers?.()) ?? [];
  const everywhere = rules.find((rule) => rule.source === '/(.*)');
  return everywhere?.headers.find((header) => header.key === name)?.value;
}

describe('the Permissions-Policy header', () => {
  it('lets this site alone open the camera, for scanning, and nothing else', async () => {
    const policy = await headerOf('Permissions-Policy');
    // `self` is this site: a page of another one framed here, or a script's frame, stays without.
    expect(policy).toBe('camera=(self), microphone=(), geolocation=(), payment=()');
  });
});
