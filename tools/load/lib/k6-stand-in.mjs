// Lets Node load `run.js` for `run.test.mjs`, which has no k6: k6's own modules stand in as recorders,
// and k6's globals read what the test gives as variables. `node --import ./k6-stand-in.mjs`.
// STAND_IN_ACCOUNTS is the accounts file's text; STAND_IN_HOME the status `/home` answers with.
import { registerHooks } from 'node:module';

/** Every request made, as `<method> <address>`. */
globalThis.asked = [];

const MODULES = {
  k6: `export const check = () => true;
export const sleep = () => undefined;
export function fail(why) { throw new Error(why); }`,
  'k6/crypto': `export default { sha256: () => '' };`,
  'k6/metrics': `export class Trend { add() {} }
export class Counter { add() {} }`,
  'k6/http': `function answer(method, address) {
  globalThis.asked.push(method + ' ' + address);
  const home = address.endsWith('/home');
  return {
    status: home ? Number(process.env.STAND_IN_HOME ?? '200') : 200,
    body: '',
    headers: {},
    timings: { duration: 1 },
    json: () => 'ok',
  };
}
export default {
  CookieJar: class {},
  get: (address) => answer('GET', address),
  post: (address) => answer('POST', address),
  request: (method, address) => answer(method, address),
};`,
};

registerHooks({
  resolve: (specifier, context, next) =>
    specifier in MODULES
      ? { url: `stand-in:${specifier}`, format: 'module', shortCircuit: true }
      : next(specifier, context),
  load: (url, context, next) =>
    url.startsWith('stand-in:')
      ? { format: 'module', source: MODULES[url.slice('stand-in:'.length)], shortCircuit: true }
      : next(url, context),
});

globalThis.__ENV = process.env;
globalThis.__VU = 0;
globalThis.__ITER = 0;
globalThis.open = () => process.env.STAND_IN_ACCOUNTS ?? '';
