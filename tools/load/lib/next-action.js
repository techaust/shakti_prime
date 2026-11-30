// How a load script calls a server action as the browser does (docs/06-api.md §4): the action's id
// is read from the page's own JavaScript, the call is a POST to the page with the `Next-Action`
// header and the arguments as JSON, and the answer is React's flight format, whose row holding the
// action's `ActionResult` is decoded here. Pure, with no k6 import, so `node --test` checks it
// (`next-action.test.mjs`); `k6.js` makes the requests.

/** The script files a page loads, as same-site paths, in the order the page names them. */
export function scriptPaths(html) {
  const found = [];
  const pattern = /<script[^>]*\ssrc="(\/_next\/static\/[^"?#]+\.js)(?:\?[^"]*)?"/g;
  for (let m = pattern.exec(html); m !== null; m = pattern.exec(html)) {
    if (!found.includes(m[1])) found.push(m[1]);
  }
  return found;
}

/**
 * The scripts a script file loads later, when a lazily loaded part of the page (a dialog, the ⌘K
 * palette) first opens: the build names them as `static/chunks/<name>.js`.
 */
export function laterScriptPaths(js) {
  const found = [];
  const pattern = /["'](?:\/_next\/)?(static\/chunks\/[\w.-]+\.js)["']/g;
  for (let m = pattern.exec(js); m !== null; m = pattern.exec(js)) {
    const path = `/_next/${m[1]}`;
    if (!found.includes(path)) found.push(path);
  }
  return found;
}

/**
 * The ids of server actions a script file refers to, by the exported name each was written under:
 * a production build calls `createServerReference("<id>", callServer, undefined,
 * findSourceMapURL, "<name>")` for every action a client component imports.
 */
export function actionIds(js) {
  const ids = {};
  const pattern = /createServerReference\)?\(\s*"([0-9a-f]{40,})"[^"]*?"([A-Za-z_$][\w$]*)"\s*\)/g;
  for (let m = pattern.exec(js); m !== null; m = pattern.exec(js)) {
    ids[m[2]] = m[1];
  }
  return ids;
}

/** The UTF-8 length of one UTF-16 code unit sequence's character starting at `i`. */
function utf8Width(text, i) {
  const code = text.charCodeAt(i);
  if (code < 0x80) return [1, 1];
  if (code < 0x800) return [2, 1];
  if (code >= 0xd800 && code <= 0xdbff) return [4, 2];
  return [3, 1];
}

/** The rows of a flight answer by id; a text row (`T<hex length>,<text>`) kept as its text. */
export function flightRows(body) {
  const rows = new Map();
  let i = 0;
  while (i < body.length) {
    const colon = body.indexOf(':', i);
    if (colon === -1) break;
    const id = body.slice(i, colon);
    let j = colon + 1;
    if (body[j] === 'T') {
      const comma = body.indexOf(',', j);
      let bytes = Number.parseInt(body.slice(j + 1, comma), 16);
      let k = comma + 1;
      while (bytes > 0 && k < body.length) {
        const [width, units] = utf8Width(body, k);
        bytes -= width;
        k += units;
      }
      rows.set(id, { text: body.slice(comma + 1, k) });
      i = k;
      continue;
    }
    const end = body.indexOf('\n', j);
    const raw = body.slice(j, end === -1 ? body.length : end);
    rows.set(id, { raw });
    i = end === -1 ? body.length : end + 1;
  }
  return rows;
}

/** The value of row `id`, with React's references inside it resolved. */
function rowValue(rows, id, seen) {
  const row = rows.get(id);
  if (row === undefined) throw new Error(`the answer has no row ${id}`);
  if (row.text !== undefined) return row.text;
  if (seen.has(id)) throw new Error(`row ${id} refers to itself`);
  seen.add(id);
  const first = row.raw[0];
  if (first === 'E') throw new Error(`the server answered an error: ${row.raw.slice(1, 200)}`);
  if (first === 'I' || first === 'H') throw new Error(`row ${id} is not a value`);
  const value = resolve(rows, JSON.parse(row.raw), seen);
  seen.delete(id);
  return value;
}

function resolve(rows, value, seen) {
  if (typeof value === 'string') {
    if (value[0] !== '$') return value;
    if (value === '$undefined') return undefined;
    if (value[1] === '$') return value.slice(1);
    if (value[1] === 'D') return value.slice(2);
    if (value[1] === 'n') return Number(value.slice(2));
    if (value[1] === '@') return rowValue(rows, value.slice(2), seen);
    if (/^\$[0-9a-f]+$/.test(value)) return rowValue(rows, value.slice(1), seen);
    throw new Error(`a value the load scripts do not read: ${value.slice(0, 40)}`);
  }
  if (Array.isArray(value)) return value.map((v) => resolve(rows, v, seen));
  if (value !== null && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const resolved = resolve(rows, v, seen);
      if (resolved !== undefined) out[k] = resolved;
    }
    return out;
  }
  return value;
}

/**
 * What a server action answered: the `ActionResult` (`{ ok: true, data }` or `{ ok: false, error }`,
 * apps/web/src/actions/result.ts) in the root row's `a`. Throws on an answer of another shape.
 */
export function actionResult(body) {
  const rows = flightRows(body);
  const root = rows.get('0');
  if (root === undefined || root.raw === undefined) throw new Error('the answer has no root row');
  const parsed = JSON.parse(root.raw);
  const answer = parsed !== null && typeof parsed === 'object' && 'a' in parsed ? parsed.a : parsed;
  return resolve(rows, answer, new Set(['0']));
}

/** The body of an action call: its arguments, as the browser encodes plain values. */
export function actionBody(args) {
  return JSON.stringify(args, (_key, value) =>
    typeof value === 'string' && value.startsWith('$') ? `$${value}` : value,
  );
}
