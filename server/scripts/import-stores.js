import fs from 'node:fs';
import path from 'node:path';
import { toStores } from '../src/import-stores.js';
import { DATA_DIR } from '../src/config.js';
const files = process.argv.slice(2);
if (!files.length) {
  console.error('Usage: npm run import:stores -- tanishq.csv fastrack.csv ...   (save Excel files as CSV first)');
  process.exit(1);
}
const all = [];
const codes = new Set();
for (const f of files) {
  const p = [f, path.resolve(process.env.INIT_CWD ?? '.', f)].find((x) => fs.existsSync(x));
  if (!p) {
    console.error(`File not found: ${f}`);
    process.exit(1);
  }
  const { stores, report } = toStores(fs.readFileSync(p, 'utf8'));
  for (const s of stores) {
    while (codes.has(s.store_code)) s.store_code += 'X';
    codes.add(s.store_code);
    all.push(s);
  }
  console.log(path.basename(p), report);
}
fs.writeFileSync(path.join(DATA_DIR, 'stores.json'), JSON.stringify(all, null, 1));
fs.rmSync(path.join(DATA_DIR, 'dev-db.json'), { force: true });
console.log(`Saved ${all.length} stores. The local database was cleared; restart the server to load them.`);
