import { beforeEach, describe, expect, it, vi } from 'vitest';
import { chromiumForRuntime } from './renderer';

// The serverless Chromium, as a stand-in: nothing is unpacked or launched here.
const serverless = vi.hoisted(() => ({
  setGraphicsMode: true,
  args: ['--headless=shell', '--no-zygote'],
  executablePath: vi.fn(() => Promise.resolve('/tmp/chromium')),
}));
vi.mock('@sparticuz/chromium', () => ({ default: serverless }));

beforeEach(() => {
  serverless.setGraphicsMode = true;
  serverless.executablePath.mockClear();
});

describe('chromiumForRuntime (ADR 0009)', () => {
  it('uses the serverless Chromium on Amplify, with its switches and no graphics stack', async () => {
    await expect(
      chromiumForRuntime({ NODE_ENV: 'production', BOS_HOSTING: 'amplify' }),
    ).resolves.toEqual({ executablePath: '/tmp/chromium', args: serverless.args });
    expect(serverless.setGraphicsMode).toBe(false);
    expect(serverless.executablePath).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['no hosted marker', { NODE_ENV: 'production' }],
    ['the local production run', { NODE_ENV: 'production', BOS_ENVIRONMENT: 'local' }],
    ['another value of BOS_HOSTING', { NODE_ENV: 'production', BOS_HOSTING: 'Amplify' }],
    ['an empty BOS_HOSTING', { NODE_ENV: 'production', BOS_HOSTING: '' }],
    ['only AWS’s own marker', { NODE_ENV: 'production', AWS_LAMBDA_FUNCTION_NAME: 'ssr' }],
  ] as const)('uses the installed Playwright Chromium with %s', async (_label, env) => {
    await expect(chromiumForRuntime(env)).resolves.toEqual({
      args: ['--font-render-hinting=none'],
    });
    expect(serverless.executablePath).not.toHaveBeenCalled();
    expect(serverless.setGraphicsMode).toBe(true);
  });
});
