import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './make-db.js';
import { seed, autoAnswer } from '../src/seed/seed.js';
import { Engine } from '../src/engine/engine.js';
import { calcRoi, ROI_DEFAULTS } from '../src/shared/roi.js';
import { toStores } from '../src/import-stores.js';
import { snapshot } from '../src/location.js';
import { addBusinessDays } from '../src/engine/rules.js';
const T0 = new Date('2027-02-01T05:00:00Z');
async function setup() {
  const db = makeDb();
  await seed(db, { demo: false });
  const c = { now: new Date(T0) };
  return { db, c, eng: new Engine(db, () => c.now) };
}
const open = (db, no) => db.find('Task', { request_no: no, status: 'open' });
const base = { target_date: '2027-06-01', store_code: 'SMP-TNQ-01' };
async function drive(db, eng, no) {
  for (let i = 0; i < 80; i++) {
    const [k] = await open(db, no);
    if (!k) break;
    const r = await db.get('Request', { request_no: no });
    await eng.complete(k.task_id, await autoAnswer(db, k, r.type), k.assignee);
  }
  return db.get('Request', { request_no: no });
}

test('cost decides the approval chain and the raiser never approves', async () => {
  const { db, eng } = await setup();
  const roles = async (cost) =>
    (await eng.create({ ...base, type: 'Renovation', cost }, 'priya')).stages[0].steps.map((s) => s.role);
  assert.deepEqual(await roles(25), ['RBM', 'RBH']);
  assert.deepEqual(await roles(85), ['RBM', 'RBH', 'NSM']);
  assert.deepEqual(await roles(140), ['RBM', 'RBH', 'NSM', 'BUSINESS_HEAD']);
  const r = await eng.create({ ...base, type: 'Renovation', cost: 85 }, 'priya');
  assert.equal(r.stages[0].steps[0].status, 'skipped');
  assert.equal((await open(db, r.request_no))[0].assignee, 'vikram');
});
test('preview equals the real route', async () => {
  const { eng } = await setup();
  const i = { ...base, store_code: 'SMP-TNQ-11', type: 'Conversion', cost: 60, target_ownership: 'Company' };
  const p = await eng.preview(i, 'neha'),
    r = await eng.create(i, 'neha');
  assert.deepEqual(
    p.route.map((x) => x.role),
    r.stages[0].steps.map((s) => s.role),
  );
  assert.deepEqual(
    p.route.map((x) => x.role),
    ['RBM', 'RBH', 'NSM', 'DIV_COMM', 'FRANCHISE_TEAM'],
  );
});
for (const type of ['Opening', 'Renovation', 'Conversion', 'Closure'])
  test(`${type} runs to completion`, async () => {
    const { db, eng } = await setup();
    const r = await eng.create(
      {
        ...base,
        type,
        cost: 90,
        cc_change: true,
        store_code_change: true,
        it_change: true,
        target_ownership: 'Franchise',
        ...(type === 'Opening'
          ? { site_name: 'New', site_lat: 12.97, site_lng: 77.6, brand: 'Tanishq', region: 'South' }
          : {}),
      },
      'priya',
    );
    assert.equal((await drive(db, eng, r.request_no)).status, 'Completed');
  });
test('relocation waits for its linked closure and opening', async () => {
  const { db, eng } = await setup();
  const r = await eng.create(
    { ...base, type: 'Relocation', cost: 90, site_name: 'New site', site_lat: 12.98, site_lng: 77.65 },
    'priya',
  );
  const p = await drive(db, eng, r.request_no);
  assert.equal(p.status, 'In progress');
  assert.equal(p.data.children.length, 2);
  await drive(db, eng, p.data.children[0]);
  assert.equal((await db.get('Request', { request_no: r.request_no })).status, 'In progress');
  await drive(db, eng, p.data.children[1]);
  assert.equal((await db.get('Request', { request_no: r.request_no })).status, 'Completed');
});
test('return goes to the requester and the new cost re-routes', async () => {
  const { db, eng } = await setup();
  const r = await eng.create({ ...base, type: 'Renovation', cost: 20 }, 'priya');
  let [k] = await open(db, r.request_no);
  await assert.rejects(eng.complete(k.task_id, { outcome: 'returned' }, 'vikram'), /comment/);
  await assert.rejects(eng.complete(k.task_id, { outcome: 'approved' }, 'rao'), /someone else/);
  await eng.complete(k.task_id, { outcome: 'returned', comment: 'Add HVAC' }, 'vikram');
  [k] = await open(db, r.request_no);
  assert.equal(k.assignee, 'priya');
  const u = await eng.complete(k.task_id, { form: { cost: 120 } }, 'priya');
  assert.equal(u.stages[0].steps.length, 4);
  assert.equal(u.status, 'In progress');
});
test('API callers cannot skip the decision', async () => {
  const { eng } = await setup();
  const r = await eng.create({ ...base, type: 'Closure', decision_approved: true }, 'priya');
  assert.equal(r.stages[0].status, 'current');
});
test('delegation and inactive users redirect tasks', async () => {
  const { db, eng } = await setup();
  await db.insert('Delegation', { user_id: 'vikram', delegate_id: 'sunita', from: '2027-01-30', to: '2027-02-05' });
  const r = await eng.create({ ...base, type: 'Renovation', cost: 20 }, 'priya'),
    [k] = await open(db, r.request_no);
  assert.equal(k.assignee, 'sunita');
  assert.equal(k.delegated_from, 'vikram');
});
test('SLA uses business days, reminds, escalates twice and is idempotent', async () => {
  const { db, eng, c } = await setup();
  assert.equal(
    (await addBusinessDays(db, new Date('2027-02-05T05:00:00Z'), 1)).toISOString().slice(0, 10),
    '2027-02-08',
  );
  await eng.create({ ...base, type: 'Renovation', cost: 20 }, 'priya');
  c.now = new Date(+T0 + 1.6 * 864e5);
  assert.deepEqual(await eng.slaTick(), { reminders: 1, escalations: 0 });
  assert.deepEqual(await eng.slaTick(), { reminders: 0, escalations: 0 });
  c.now = new Date(+T0 + 4 * 864e5);
  assert.equal((await eng.slaTick()).escalations, 2);
  assert.equal((await eng.slaTick()).escalations, 0);
});
test('ROI maths', () => {
  const r = calcRoi({ mode: 'full', capex: 100, sales: 1000, growth: 0, margin: 10, rent: 0, opex: 5 });
  assert.equal(r.payback, 2);
  assert.equal(Math.round(r.roiPct), 200);
  assert.ok(Math.abs(r.irrPct - 44.6) < 0.3);
  assert.equal(calcRoi({ ...ROI_DEFAULTS.Renovation, margin: 1 }).payback, null);
  assert.throws(() => calcRoi({ capex: 'x' }));
});
test('store import handles aliases, swapped coordinates, bad rows and duplicates', () => {
  const { stores, report } = toStores(
    'Brand Name,Store Name,City,State,Latitude,Longitude\nTANISHQ,A,Bengaluru,Karnataka,12.97,77.64\nTitan Eye+,B,Delhi,Delhi,77.2,28.6\nHelios,C,X,Y,0,0\nTANISHQ,A,Bengaluru,Karnataka,12.97,77.64\n',
  );
  assert.equal(stores.length, 2);
  assert.equal(stores[0].region, 'South');
  assert.equal(stores[1].brand, 'Titan Eye+');
  assert.equal(stores[1].lat, 28.6);
  assert.equal(report.rejected.length, 1);
  assert.equal(report.duplicates, 1);
});
test('location gives a score only where data exists', async () => {
  const { db } = await setup();
  const a = await snapshot(db, { lat: 12.9719, lng: 77.6412, radius: 3, brand: 'Tanishq', exclude: 'SMP-TNQ-01' });
  assert.equal(a.stores.length, 6);
  assert.ok(a.score > 0 && a.score <= 100);
  assert.equal((await snapshot(db, { lat: 28.6, lng: 77.2, radius: 3, brand: 'Tanishq' })).score, null);
});

test('ROI route follows the submitted model', async () => {
  for (const [inputs, ceo] of [
    [ROI_DEFAULTS.Renovation, false],
    [{ ...ROI_DEFAULTS.Renovation, capex: 160 }, true],
    [{ ...ROI_DEFAULTS.Renovation, margin: 9 }, true],
  ]) {
    const { db, eng } = await setup();
    const { request_no: no } = await eng.create({ ...base, type: 'Renovation', cost: 85 }, 'priya');
    for (;;) {
      const [k] = await open(db, no);
      const answer = k.form === 'roi' ? { form: { inputs } } : await autoAnswer(db, k, 'Renovation');
      const r = await eng.complete(k.task_id, answer, k.assignee);
      if (k.form !== 'roi') continue;
      assert.equal(
        r.stages.find((s) => s.key === 'roi').steps.some((s) => s.role === 'CEO'),
        ceo,
      );
      break;
    }
  }
});
