/* eslint-disable no-restricted-syntax -- k6 and Node load these ES modules by their file name, so the imports carry .js; Turbopack never builds tools/load, and no file here reaches a fenced module. */
// `node --test tools/load/lib/*.test.mjs`: how the load scripts find and read server actions.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  actionBody,
  actionIds,
  actionResult,
  flightRows,
  laterScriptPaths,
  scriptPaths,
} from './next-action.js';

test('a page’s scripts are read from its script tags, once each', () => {
  const html =
    '<script src="/_next/static/chunks/0a1b.js" async=""></script>' +
    '<script src="/_next/static/chunks/2c-d_e.js?dpl=x" async></script>' +
    '<script src="/_next/static/chunks/0a1b.js"></script>' +
    '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script>' +
    '<link rel="preload" href="/_next/static/chunks/9z.js"/>';
  assert.deepEqual(scriptPaths(html), [
    '/_next/static/chunks/0a1b.js',
    '/_next/static/chunks/2c-d_e.js',
  ]);
});

test('scripts loaded later are read from the names the build writes into a script', () => {
  const js =
    's.v(t=>Promise.all(["static/chunks/1mm70_1yly8di.js","static/chunks/2cuvo7arvv0lg.js"]' +
    '.map(t=>s.l(t))));x("static/chunks/1mm70_1yly8di.js");y("/_next/static/chunks/3a.js")';
  assert.deepEqual(laterScriptPaths(js), [
    '/_next/static/chunks/1mm70_1yly8di.js',
    '/_next/static/chunks/2cuvo7arvv0lg.js',
    '/_next/static/chunks/3a.js',
  ]);
});

test('an action’s id is read by the name it was exported under', () => {
  // As a production build of 30-11-2026 wrote them.
  const js =
    'let n=(0,h.createServerReference)("40413ab502dd6da6cecb5b57764fc8ec7c7365561e",h.callServer,void 0,h.findSourceMapURL,"searchPalette");' +
    'var r=(0,a.createServerReference)("6098fe33a1b2c3d4e5f60718293a4b5c6d7e8f9012",a.callServer,void 0,a.findSourceMapURL,"logCall")';
  assert.deepEqual(actionIds(js), {
    searchPalette: '40413ab502dd6da6cecb5b57764fc8ec7c7365561e',
    logCall: '6098fe33a1b2c3d4e5f60718293a4b5c6d7e8f9012',
  });
  assert.deepEqual(actionIds('createServerReference("short",x,"name")'), {});
});

test('an answer’s result is read from the root row, with its references resolved', () => {
  const body =
    '0:{"a":"$@1","f":"","b":"build-1"}\n' +
    '1:{"ok":true,"data":{"items":[{"id":"a","note":"$undefined","code":"$$5","at":"$D2026-11-30T10:00:00.000Z","more":"$2"}],"nextCursor":null}}\n' +
    '2:["x","y"]\n';
  assert.deepEqual(actionResult(body), {
    ok: true,
    data: {
      items: [{ id: 'a', code: '$5', at: '2026-11-30T10:00:00.000Z', more: ['x', 'y'] }],
      nextCursor: null,
    },
  });
});

test('a result inlined in the root row and a refusal are read too', () => {
  assert.deepEqual(actionResult('0:{"a":{"ok":false,"error":"conflict"},"f":""}\n'), {
    ok: false,
    error: 'conflict',
  });
});

test('a text row is cut at its length in UTF-8 bytes, a newline inside it included', () => {
  const text = 'Kherovan ₹ 12\nline two';
  const bytes = new TextEncoder().encode(text).length;
  const body = `1:T${bytes.toString(16)},${text}0:{"a":{"ok":true,"data":"$1"}}\n`;
  assert.equal(flightRows(body).get('1').text, text);
  assert.deepEqual(actionResult(body), { ok: true, data: text });
});

test('an error row or a missing root is no result', () => {
  assert.throws(() => actionResult('0:{"a":"$@1"}\n1:E{"digest":"123"}\n'), /error/);
  assert.throws(() => actionResult('1:{"ok":true}\n'), /root/);
});

test('the arguments go as JSON, a string starting with $ escaped as React escapes it', () => {
  assert.equal(
    actionBody([{ q: '$5', n: 1, list: ['a', '$b'] }, 'key']),
    '[{"q":"$$5","n":1,"list":["a","$$b"]},"key"]',
  );
});
