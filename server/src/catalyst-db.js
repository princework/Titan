// The storage port of db.js on Catalyst Data Store: find, get, insert, update, replaceAll.
import { AsyncLocalStorage } from 'node:async_hooks';
import { TABLES, TEXT_MAX } from './catalyst-schema.js';

const PAGE = 300; // most rows one ZCQL SELECT returns
const BATCH = 200; // most rows one bulk write takes
const SAFE = /^[\w .:@+&-]{1,255}$/; // the only values ever placed in a query

/** Record to columns. Escaping to ASCII keeps ₹ and emoji intact: Data Store turns 4-byte characters into "?". */
function encode(n, { ROWID, ...rec }) {
  const { keys, docs } = TABLES[n];
  let s = JSON.stringify(rec).replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const out = {};
  for (const k of keys) out[`k_${k}`] = String(rec[k] ?? '').slice(0, 255);
  // Each part sits between bars, so a trimmed edge can never lose a space.
  for (let i = 1; i <= docs; i++) {
    const part = s.slice(0, TEXT_MAX - 2);
    out[`doc_${i}`] = part && `|${part}|`;
    s = s.slice(part.length);
  }
  if (s) throw Object.assign(new Error(`This ${n} record is too long to save`), { status: 413 });
  return out;
}
/** ROWIDs are larger than a JavaScript number can hold, so they stay strings. */
function decode(n, row) {
  let s = '';
  for (let i = 1; i <= TABLES[n].docs; i++) s += (row[`doc_${i}`] ?? '').slice(1, -1);
  return { ROWID: String(row.ROWID), ...JSON.parse(s) };
}

export class CatalystDb {
  constructor() {
    this.als = new AsyncLocalStorage();
  }
  /** AppSail hands out credentials per request, so every call runs inside the Catalyst app of its own request. */
  withApp(app, fn) {
    return this.als.run(app, fn);
  }
  get app() {
    const a = this.als.getStore();
    if (!a) throw new Error('Data Store was used outside a request');
    return a;
  }
  table(n) {
    if (!TABLES[n]) throw new Error(`Unknown table ${n}`);
    return this.app.datastore().table(n);
  }
  async select(n, conds) {
    if (!TABLES[n]) throw new Error(`Unknown table ${n}`);
    const where = conds.length ? ` WHERE ${conds.join(' AND ')}` : '';
    const out = [];
    for (let at = 0; ; at += PAGE) {
      const page = await this.app
        .zcql()
        .executeZCQLQuery(`SELECT * FROM ${n}${where} ORDER BY ROWID LIMIT ${at}, ${PAGE}`);
      out.push(...page.map((r) => decode(n, r[n])));
      if (page.length < PAGE) return out;
    }
  }
  async find(n, where = {}) {
    if (typeof where === 'function') return (await this.select(n, [])).filter(where);
    const conds = Object.entries(where)
      .filter(([k, v]) => TABLES[n]?.keys.includes(k) && typeof v === 'string' && SAFE.test(v))
      .map(([k, v]) => `k_${k} = '${v}'`);
    // The exact check runs again here: it covers fields without a column and values left out of the query.
    return (await this.select(n, conds)).filter((r) => Object.entries(where).every(([k, v]) => r[k] === v));
  }
  async get(n, where) {
    return (await this.find(n, where))[0] ?? null;
  }
  async insert(n, row) {
    return decode(n, await this.table(n).insertRow(encode(n, row)));
  }
  async insertMany(n, rows) {
    for (let i = 0; i < rows.length; i += BATCH)
      await this.table(n).insertRows(rows.slice(i, i + BATCH).map((r) => encode(n, r)));
  }
  async update(n, id, patch) {
    if (!/^\d+$/.test(String(id))) throw new Error('Bad ROWID');
    const [before] = await this.select(n, [`ROWID = ${id}`]);
    if (!before) throw new Error(`${n} ${id} not found`);
    const after = { ...before, ...patch, ROWID: String(id) };
    await this.table(n).updateRow({ ROWID: String(id), ...encode(n, after) });
    return structuredClone(after);
  }
  async replaceAll(n, rows) {
    const old = (await this.select(n, [])).map((r) => r.ROWID);
    for (let i = 0; i < old.length; i += BATCH) await this.table(n).deleteRows(old.slice(i, i + BATCH));
    await this.insertMany(n, rows);
  }
  /** Fills an empty Data Store. AppUser goes last and marks completion. Never deletes: a half-filled store stops here. */
  async seedFrom(memory) {
    if ((await this.find('AppUser')).length) return false;
    const names = Object.keys(TABLES).filter((n) => n !== 'AppUser');
    for (const n of names)
      if ((await this.select(n, [])).length)
        throw new Error(`First-time setup found rows in ${n} but no users. Empty the tables, then try again.`);
    for (const n of [...names, 'AppUser'])
      await this.insertMany(
        n,
        (await memory.find(n)).map(({ ROWID, ...r }) => r),
      );
    return true;
  }
}

/** Express middleware: opens the Catalyst app for the request and fills an empty store once. */
export function catalystSession(db, initialize, makeSeed) {
  let ready = null;
  return (req, _res, next) => {
    let app;
    try {
      app = initialize(req);
    } catch (e) {
      return next(e);
    }
    db.withApp(app, () => {
      ready ??= makeSeed()
        .then((m) => db.seedFrom(m))
        .catch((e) => {
          ready = null; // try again on the next request
          throw e;
        });
      ready.then(() => next(), next);
    });
  };
}
