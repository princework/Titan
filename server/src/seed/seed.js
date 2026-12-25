import { Engine } from '../engine/engine.js';
import { STORE_LIFECYCLE_V1 } from '../engine/definition.js';
import * as M from './masters.js';
import * as G from './geo.js';
import { ROI_DEFAULTS } from '../shared/roi.js';

export async function seed(db, { demo = true, storeRows = null } = {}) {
  await db.insert('ProcessDefinition', STORE_LIFECYCLE_V1);
  for (const [t, rows] of [
    ['AppUser', M.users],
    ['OrgMapping', M.orgMapping],
    ['ApprovalMatrix', M.approvalMatrix],
    ['SlaMatrix', M.slaMatrix],
    ['Holiday', M.holidays],
    ['Delegation', []],
    ['Store', storeRows ?? G.stores],
    ['Competitor', G.competitors],
    ['Poi', G.pois],
    ['Demographic', G.demographics],
  ])
    await db.replaceAll(t, rows);
  if (demo) await demoRequests(db);
}
/** Demo requests are created by the real engine with a moving clock, so their history is genuine engine output. */
async function demoRequests(db) {
  let t = Date.now();
  const eng = new Engine(db, () => new Date(t));
  const stores = await db.find('Store'),
    pickStore = (b, r) => stores.find((s) => s.brand === b && s.region === r) ?? stores.find((s) => s.region === r);
  const target = new Date(Date.now() + 75 * 864e5).toISOString().slice(0, 10);
  const plan = [
    [
      'Renovation',
      'Tanishq',
      'South',
      { cost: 85, cc_change: true, notes: 'Facade refresh, bridal lounge expansion, new lighting and HVAC.' },
      15,
      0.2,
    ],
    ['Conversion', 'Fastrack', 'North', { cost: 48, target_ownership: 'Franchise', store_code_change: true }, 4, 1],
    ['Closure', 'Titan Eye+', 'South', { cost: 0, reason: 'Non-viable' }, 3, 9],
    ['Renovation', 'Tanishq', 'West', { cost: 140, it_change: true }, 1, 2.5],
    ['Renovation', 'Tanishq', 'North', { cost: 22 }, 0, 0.3],
    ['Closure', 'Helios', 'North', { cost: 0, reason: 'Lease expiry' }, 60, 0],
  ];
  for (const [type, brand, region, extra, steps, ageDays] of plan) {
    const s = pickStore(brand, region);
    if (!s) continue;
    const m = (await db.find('OrgMapping', { role_key: 'RBM' }))
      .filter((r) => r.region === region)
      .sort((a, b) => (a.brand === s.brand ? -1 : 1) - (b.brand === s.brand ? -1 : 1))[0];
    if (!m) continue;
    // Start each request so that its open task is a few hours or days old.
    t = Date.now() - Math.min(steps, 16) * 26 * 36e5 - ageDays * 864e5;
    const r = await eng.create({ type, store_code: s.store_code, target_date: target, ...extra }, m.user_id);
    for (let i = 0; i < steps; i++) {
      t = Math.min(t + 26 * 36e5, Date.now() - 36e5);
      const k = (await db.find('Task', { request_no: r.request_no, status: 'open' }))[0];
      if (!k) break;
      await eng.complete(k.task_id, await autoAnswer(db, k, type), k.assignee);
    }
  }
}
export async function autoAnswer(db, k, type) {
  const form =
    k.form === 'assets'
      ? {
          assets: (await db.find('Asset', { request_no: k.request_no, category: k.category })).map((a, i) => ({
            asset_id: a.asset_id,
            ...(i === 1
              ? { classification: 'Scrap', action: 'Scrap' }
              : { classification: 'Usable', action: 'Transfer to store' }),
          })),
        }
      : k.form === 'roi'
        ? { inputs: ROI_DEFAULTS[type] }
        : {};
  return { outcome: k.approval ? 'approved' : 'done', form };
}
