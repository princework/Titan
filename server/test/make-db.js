// TEST_DB=catalyst runs the same tests on the Data Store adapter.
import { MemoryDb } from '../src/db.js';
import { CatalystDb } from '../src/catalyst-db.js';
import { fakeCatalyst } from './fake-catalyst.js';
export function makeDb() {
  if (process.env.TEST_DB !== 'catalyst') return new MemoryDb();
  const db = new CatalystDb();
  db.als.enterWith(fakeCatalyst());
  return db;
}
