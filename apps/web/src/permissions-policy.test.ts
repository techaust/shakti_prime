import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A browser refuses the camera and the microphone when the site's own header does, whatever the
 * person allows, and no journey sees it: a test browser has neither. So the header is held against
 * the code that asks for them.
 */
const config = readFileSync(join(import.meta.dirname, '..', 'next.config.ts'), 'utf8');
const policy = /value: '(camera=[^']+)'/.exec(config)?.[1] ?? '';

const source = readdirSync(import.meta.dirname, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /(?<!\.test)\.tsx?$/.test(entry.name))
  .map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8'))
  .join('\n');

describe('the Permissions-Policy header', () => {
  it.each([
    ['camera', /getUserMedia\(/],
    ['microphone', /setMicrophoneEnabled\(/],
    ['geolocation', /navigator\.geolocation/],
    ['payment', /new PaymentRequest\(/],
  ])('gives %s to our own pages when a page asks for it, and to nobody otherwise', (name, asks) => {
    expect(policy.split(', ')).toContain(`${name}=${asks.test(source) ? '(self)' : '()'}`);
  });
});
