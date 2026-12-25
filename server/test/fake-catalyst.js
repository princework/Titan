// A strict stand-in for the Catalyst SDK. It enforces the documented Data Store limits, so tests fail here first.
import { TABLES, columnsOf } from '../src/catalyst-schema.js';
export function fakeCatalyst() {
  const t = Object.fromEntries(Object.keys(TABLES).map((n) => [n, []]));
  let id = 64255000000100000n; // real ROWIDs are above Number.MAX_SAFE_INTEGER
  const store = (n, row) => {
    const cols = Object.fromEntries(columnsOf(n).map((c) => [c.column_name, c]));
    const out = {};
    for (const [k, v] of Object.entries(row)) {
      if (k === 'ROWID') continue;
      if (!cols[k]) throw new Error(`No column ${n}.${k}`);
      if (typeof v !== 'string') throw new Error(`${n}.${k} is not text`);
      if (v.length > (cols[k].max_length ?? 10000)) throw new Error(`${n}.${k} is too long`);
      out[k] = v.trim().replace(/[\u{10000}-\u{10FFFF}]/gu, '?');
    }
    return out;
  };
  const table = (n) => ({
    insertRow: async (r) => {
      const row = { ROWID: String(id++), ...store(n, r) };
      t[n].push(row);
      return { ...row };
    },
    insertRows: async (rs) => {
      if (!rs.length || rs.length > 200) throw new Error('Bulk write takes 1 to 200 rows');
      return Promise.all(rs.map((r) => table(n).insertRow(r)));
    },
    updateRow: async (r) => {
      const row = t[n].find((x) => x.ROWID === r.ROWID);
      if (!row) throw new Error('No such row');
      return { ...Object.assign(row, store(n, r)) };
    },
    deleteRows: async (ids) => {
      if (!ids.length || ids.length > 200) throw new Error('Bulk delete takes 1 to 200 rows');
      t[n] = t[n].filter((r) => !ids.includes(r.ROWID));
    },
  });
  const executeZCQLQuery = async (q) => {
    const m = /^SELECT \* FROM (\w+)(?: WHERE (.+))? ORDER BY ROWID LIMIT (\d+), (\d+)$/.exec(q);
    if (!m || +m[4] > 300) throw new Error(`Bad ZCQL: ${q}`);
    const conds = (m[2]?.split(' AND ') ?? []).map((c) => {
      const x = /^(\w+) = (?:'([^']*)'|(\d+))$/.exec(c);
      if (!x) throw new Error(`Bad condition: ${c}`);
      return [x[1], x[2] ?? x[3]];
    });
    return t[m[1]]
      .filter((r) => conds.every(([k, v]) => r[k] === v))
      .slice(+m[3], +m[3] + +m[4])
      .map((r) => ({ [m[1]]: { ...r } }));
  };
  return { tables: t, datastore: () => ({ table }), zcql: () => ({ executeZCQLQuery }) };
}
