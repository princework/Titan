import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryDb } from '../src/db.js';
import { CatalystDb, catalystSession } from '../src/catalyst-db.js';
import { seed } from '../src/seed/seed.js';
import { fakeCatalyst } from './fake-catalyst.js';
process.env.AUTH_MODE = 'demo';
const { signIn } = await import('./session.js');
const { createApp } = await import('../src/app.js');
const run = (fn) => {
  const db = new CatalystDb(),
    app = fakeCatalyst();
  return db.withApp(app, () => fn(db, app));
};

test('long text, rupee signs, emoji and spaces survive storage', () =>
  run(async (db) => {
    const data = { notes: ' ₹ 😀 "quoted" it\'s \\ ' + 'a b  '.repeat(4000) + ' ' };
    const r = await db.insert('Request', { request_no: 'SLM-1', data });
    assert.equal(typeof r.ROWID, 'string');
    assert.deepEqual((await db.get('Request', { request_no: 'SLM-1' })).data, data);
    await assert.rejects(db.insert('Request', { request_no: 'SLM-2', data: 'x'.repeat(50000) }), { status: 413 });
  }));
test('lists longer than one page are complete and stay in order', () =>
  run(async (db) => {
    await db.replaceAll(
      'Store',
      Array.from({ length: 750 }, (_, i) => ({ store_code: `S${i}`, brand: i % 2 ? 'Mia' : 'Zoya' })),
    );
    assert.deepEqual(
      (await db.find('Store')).map((s) => s.store_code),
      Array.from({ length: 750 }, (_, i) => `S${i}`),
    );
    assert.equal((await db.find('Store', { brand: 'Mia' })).length, 375);
  }));
test('hostile values never reach a query', () =>
  run(async (db) => {
    await db.insert('Store', { store_code: 'A' });
    assert.equal(await db.get('Store', { store_code: "x' OR k_store_code = 'A" }), null);
    await assert.rejects(db.update('Store', '1 OR ROWID > 0', {}));
    await assert.rejects(db.find('Store WHERE 1'));
  }));
test('first request fills an empty store once, and never overwrites a partly filled one', async (t) => {
  const cat = fakeCatalyst(),
    db = new CatalystDb();
  let seeds = 0;
  const makeSeed = async () => {
    seeds++;
    const m = new MemoryDb();
    await seed(m);
    return m;
  };
  const srv = createApp(db, { session: catalystSession(db, () => cat, makeSeed) }).listen(0);
  t.after(() => srv.close());
  const cookie = await signIn(`http://localhost:${srv.address().port}`);
  const get = (p) =>
    fetch(`http://localhost:${srv.address().port}${p}`, { headers: { 'x-demo-user': 'admin', cookie } }).then(
      async (r) => [r.status, await r.json()],
    );
  assert.equal((await get('/api/health'))[0], 200);
  assert.equal(seeds, 0);
  const all = await Promise.all([get('/api/requests'), get('/api/stores'), get('/api/dashboard')]);
  assert.deepEqual(
    all.map((x) => x[0]),
    [200, 200, 200],
  );
  assert.equal(all[0][1].length, 6);
  assert.equal(seeds, 1);
  cat.tables.AppUser.length = 0;
  await db.withApp(cat, () => assert.rejects(db.seedFrom(new MemoryDb()), /Empty the tables/));
  assert.equal(cat.tables.Request.length, 6);
});
