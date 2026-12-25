import test from 'node:test';
import assert from 'node:assert/strict';
process.env.AUTH_MODE = 'demo';
delete process.env.OPENAI_API_KEY;
const { signIn } = await import('./session.js'),
  { makeDb } = await import('./make-db.js'),
  { seed } = await import('../src/seed/seed.js'),
  { createApp } = await import('../src/app.js');
test('API access rules', async (t) => {
  const db = makeDb();
  await seed(db);
  const srv = createApp(db).listen(0);
  t.after(() => srv.close());
  const url = `http://localhost:${srv.address().port}`;
  const denied = await fetch(`${url}/api/stores`, { headers: { 'x-demo-user': 'admin' } });
  assert.equal(denied.status, 401, 'a persona header without a sign-in is refused');
  const forged = await fetch(`${url}/api/stores`, {
    headers: { 'x-demo-user': 'admin', cookie: `slm_session=${Date.now() + 1e9}.${'0'.repeat(64)}` },
  });
  assert.equal(forged.status, 401);
  const bad = await fetch(`${url}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"username":"tester","password":"no"}',
  });
  assert.equal(bad.status, 401);
  const cookie = await signIn(url);
  const call = async (u, p, body, method = body ? 'POST' : 'GET') => {
    const r = await fetch(url + p, {
      method,
      headers: { 'content-type': 'application/json', cookie, ...(u ? { 'x-demo-user': u } : {}) },
      body: body && JSON.stringify(body),
    });
    return [r.status, await r.json()];
  };
  assert.equal((await call(null, '/api/stores'))[0], 401);
  const [, north] = await call('neha', '/api/stores');
  assert.ok(north.length && north.every((s) => s.region === 'North' && s.brand === 'Tanishq'));
  assert.equal(
    (
      await call('neha', '/api/requests', {
        type: 'Renovation',
        store_code: 'SMP-TNQ-01',
        cost: 10,
        target_date: '2027-06-01',
      })
    )[0],
    403,
  );
  assert.equal(
    (await call('rao', '/api/requests', { type: 'Closure', store_code: 'SMP-TNQ-01', target_date: '2027-06-01' }))[0],
    403,
  );
  assert.equal((await call('priya', '/api/admin/masters'))[0], 403);
  assert.equal((await call(null, '/internal/sla-tick', {}))[0], 403);
  assert.equal((await call('priya', '/api/ai/site-review', { store_code: 'SMP-TNQ-01', radius: 3 }))[0], 503);
  const [, m] = await call('admin', '/api/admin/masters'),
    row = m.ApprovalMatrix[0];
  assert.equal(
    (await call('admin', `/api/admin/masters/ApprovalMatrix/${row.ROWID}`, { chain: ['NOBODY'] }, 'PUT'))[0],
    400,
  );
  await call('admin', `/api/admin/masters/ApprovalMatrix/${row.ROWID}`, { chain: ['RBM', 'RBH', 'CEO'] }, 'PUT');
  const [, p] = await call('priya', '/api/route-preview', { type: 'Renovation', store_code: 'SMP-TNQ-01', cost: 10 });
  assert.equal(p.route.at(-1).role, 'CEO');
  const [, d] = await call('admin', '/api/dashboard');
  assert.ok(d.open > 0);
});
