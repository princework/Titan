// Storage port. Everything above this file is async and knows only these five methods.
// Phase 2 adds catalyst-db.js with the same methods on Catalyst Data Store.
import fs from 'node:fs';
export class MemoryDb {
  constructor(file = null) {
    this.file = file;
    this.t = {};
    this.seq = 0;
    if (file && fs.existsSync(file)) {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      this.t = j.t;
      this.seq = j.seq;
    }
  }
  table(n) {
    return (this.t[n] ??= []);
  }
  async find(n, where = {}) {
    const f = typeof where === 'function' ? where : (r) => Object.entries(where).every(([k, v]) => r[k] === v);
    return structuredClone(this.table(n).filter(f));
  }
  async get(n, where) {
    return (await this.find(n, where))[0] ?? null;
  }
  async insert(n, row) {
    const r = { ROWID: ++this.seq, ...structuredClone(row) };
    this.table(n).push(r);
    this.save();
    return structuredClone(r);
  }
  async update(n, id, patch) {
    const r = this.table(n).find((x) => x.ROWID === id);
    if (!r) throw new Error(`${n} ${id} not found`);
    Object.assign(r, structuredClone(patch));
    this.save();
    return structuredClone(r);
  }
  async replaceAll(n, rows) {
    this.t[n] = [];
    for (const r of rows) this.table(n).push({ ROWID: ++this.seq, ...structuredClone(r) });
    this.save();
  }
  save() {
    if (!this.file) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => fs.writeFileSync(this.file, JSON.stringify({ t: this.t, seq: this.seq })), 50);
  }
}
