import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Engine, inIndia } from './engine/engine.js';
import { config } from './config.js';
import { test, factsOf } from './engine/rules.js';
import { snapshot } from './location.js';
import { siteReview, aiReady } from './ai.js';
import { login, logout, requireLogin } from './auth.js';

const fail = (m, status = 400) => Object.assign(new Error(m), { status });
const h = (fn) => (req, res, next) =>
  fn(req, res)
    .then((x) => x !== undefined && res.json(x))
    .catch(next);
const MASTERS = {
  OrgMapping: ['user_id', 'backup_user_id', 'effective_from', 'effective_to'],
  ApprovalMatrix: ['chain', 'active'],
  SlaMatrix: ['days', 'reminder_pct', 'esc1_role', 'esc2_role', 'business_days_only'],
};

export function createApp(db, { clock, session } = {}) {
  const app = express(),
    eng = new Engine(db, clock);
  app.locals.engine = eng;
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.get('/api/health', (_q, r) => r.json({ ok: true, auth: config.authMode, ai: aiReady() }));
  app.post('/api/login', (q, r, n) => login(q, r).catch(n));
  app.post('/api/logout', logout);
  if (config.authMode === 'demo') app.use('/api', requireLogin);
  if (session) app.use(['/api', '/internal'], session);
  app.post(
    '/internal/sla-tick',
    h(async (q) => {
      if (!config.cronSecret || q.get('x-cron-secret') !== config.cronSecret) throw fail('Not allowed', 403);
      return eng.slaTick();
    }),
  );
  app.get(
    '/api/personas',
    h(async () => {
      if (config.authMode !== 'demo') throw fail('Not available', 404);
      return (await db.find('AppUser', { persona: true })).map(({ user_id, name, title, admin }) => ({
        user_id,
        name,
        title,
        admin,
      }));
    }),
  );

  app.use('/api', (q, _r, next) => {
    (async () => {
      if (config.authMode !== 'demo')
        throw fail('Sign-in is not configured. Complete the Catalyst Authentication task in CLAUDE.md.', 501);
      const user = await db.get('AppUser', { user_id: q.get('x-demo-user') ?? '' });
      if (user?.status !== 'active') throw fail('Please sign in', 401);
      q.user = user;
      q.scope = user.scope === 'all' ? null : (await db.find('OrgMapping')).filter((m) => m.user_id === user.user_id);
    })().then(() => next(), next);
  });
  const inScope = (q, o) =>
    !q.scope ||
    q.scope.some((m) => (m.brand === 'All' || m.brand === o.brand) && (m.region === 'All' || m.region === o.region));
  const isAdmin = (q) => {
    if (!q.user.admin) throw fail('Only an admin can do this', 403);
  };
  const visible = async (q) => {
    const mine = new Set((await db.find('Task', { assignee: q.user.user_id })).map((t) => t.request_no));
    return (await db.find('Request')).filter(
      (r) => r.raised_by === q.user.user_id || mine.has(r.request_no) || inScope(q, r),
    );
  };
  const people = async () =>
    Object.fromEntries((await db.find('AppUser')).map((u) => [u.user_id, { name: u.name, title: u.title }]));
  const view = (t, now = new Date()) => ({
    ...t,
    sla:
      t.status !== 'open'
        ? 'closed'
        : now > new Date(t.due_at)
          ? 'overdue'
          : now >= new Date(t.remind_at)
            ? 'risk'
            : 'ok',
  });

  app.get(
    '/api/me',
    h(async (q) => {
      const roles = [...new Set((await db.find('OrgMapping', { user_id: q.user.user_id })).map((m) => m.role_key))];
      return {
        ...q.user,
        roles,
        can_raise: roles.some((r) => ['RBM', 'REG_BD'].includes(r)),
        ai: aiReady(),
        demo: config.authMode === 'demo',
        people: await people(),
      };
    }),
  );
  app.get(
    '/api/stores',
    h(async (q) => (await db.find('Store')).filter((s) => inScope(q, s))),
  );
  app.get(
    '/api/tasks',
    h(async (q) => {
      const rq = Object.fromEntries((await db.find('Request')).map((r) => [r.request_no, r]));
      return (await db.find('Task', { assignee: q.user.user_id, status: 'open' }))
        .map((t) => ({ ...view(t), store_name: rq[t.request_no].store_name, type: rq[t.request_no].type }))
        .sort((a, b) => a.due_at.localeCompare(b.due_at));
    }),
  );
  app.get(
    '/api/requests',
    h(async (q) => {
      const open = await db.find('Task', { status: 'open' }),
        rs = await visible(q),
        at = Object.fromEntries((await db.find('Store')).map((s) => [s.store_code, s]));
      return rs
        .map((r) => {
          const ts = open.filter((t) => t.request_no === r.request_no).map((t) => view(t));
          return {
            request_no: r.request_no,
            type: r.type,
            store_name: r.store_name,
            brand: r.brand,
            region: r.region,
            lat: r.data.site_lat ?? at[r.store_code]?.lat ?? null,
            lng: r.data.site_lng ?? at[r.store_code]?.lng ?? null,
            status: r.status,
            raised_at: r.raised_at,
            raised_by: r.raised_by,
            parent_no: r.parent_no,
            cost: r.data.cost,
            stage: r.stages[r.stage]?.label ?? '',
            group: r.stages[r.stage]?.group ?? '',
            waiting_on: ts.map((t) => t.assignee),
            sla: ts.some((t) => t.sla === 'overdue') ? 'overdue' : ts.some((t) => t.sla === 'risk') ? 'risk' : 'ok',
          };
        })
        .sort((a, b) => b.request_no.localeCompare(a.request_no));
    }),
  );
  app.post(
    '/api/requests',
    h(async (q) => {
      const roles = (await db.find('OrgMapping', { user_id: q.user.user_id })).map((m) => m.role_key);
      if (!roles.some((r) => ['RBM', 'REG_BD'].includes(r)))
        throw fail('Only a Regional Business Manager or Business Development can raise a request', 403);
      const s = q.body.type === 'Opening' ? q.body : await db.get('Store', { store_code: q.body.store_code ?? '' });
      if (s && !inScope(q, s)) throw fail('This store is outside your brand or region', 403);
      return eng.create(q.body, q.user.user_id);
    }),
  );
  app.post(
    '/api/route-preview',
    h((q) => eng.preview(q.body, q.user.user_id)),
  );
  app.get(
    '/api/requests/:no',
    h(async (q) => {
      const r = (await visible(q)).find((x) => x.request_no === q.params.no);
      if (!r) throw fail('Request not found', 404);
      const w = { request_no: r.request_no };
      const def = await eng.definition(r.process_version);
      return {
        ...r,
        // Stages that will not run for this request are shown as skipped, not as pending.
        stages: r.stages.map((s) =>
          s.status === 'pending' &&
          s.key !== 'writeoff' &&
          !test(def.stages.find((d) => d.key === s.key)?.when, factsOf(r))
            ? { ...s, status: 'skipped' }
            : s,
        ),
        store: r.store_code ? await db.get('Store', { store_code: r.store_code }) : null,
        tasks: (await db.find('Task', w)).map((t) => view(t)),
        audit: (await db.find('AuditLog', w)).reverse(),
        assets: await db.find('Asset', w),
        roi: (await db.find('RoiModel', w)).at(-1) ?? null,
      };
    }),
  );
  app.post(
    '/api/tasks/:id/complete',
    h((q) => eng.complete(q.params.id, q.body ?? {}, q.user.user_id)),
  );
  app.post(
    '/api/tasks/:id/reassign',
    h(async (q) => {
      isAdmin(q);
      return eng.reassign(q.params.id, q.body.to, q.user.user_id);
    }),
  );

  const site = async (q) => {
    const radius = Number(q.query.radius ?? q.body?.radius ?? 3);
    if (![1, 3, 5].includes(radius)) throw fail('Radius must be 1, 3 or 5 km');
    const code = q.query.store_code ?? q.body?.store_code;
    if (code) {
      const s = await db.get('Store', { store_code: code });
      if (!s) throw fail('Store not found', 404);
      return snapshot(db, { lat: s.lat, lng: s.lng, radius, brand: s.brand, exclude: code });
    }
    const lat = Number(q.query.lat ?? q.body?.lat),
      lng = Number(q.query.lng ?? q.body?.lng);
    if (!inIndia(lat, lng)) throw fail('Pick a point in India');
    return snapshot(db, { lat, lng, radius, brand: String(q.query.brand ?? q.body?.brand ?? 'Tanishq') });
  };
  app.get('/api/location', h(site));
  const hits = new Map();
  app.post(
    '/api/ai/site-review',
    h(async (q) => {
      const now = Date.now(),
        r = (hits.get(q.user.user_id) ?? []).filter((t) => now - t < 36e5);
      if (r.length >= 20) throw fail('AI review limit reached. Try again in an hour.', 429);
      hits.set(q.user.user_id, [...r, now]);
      const s = await site(q),
        slim = (x) =>
          x.slice(0, 12).map(({ name, brand, category, km, threat }) => ({ name, brand, category, km, threat }));
      const p = q.body.proposal ?? {},
        num = (v) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : null);
      return siteReview({
        brand: s.brand,
        radius_km: s.radius,
        score: s.score,
        score_factors: s.factors,
        demographics: s.demographics,
        titan_stores: slim(s.stores),
        competitors: slim(s.competitors),
        competitor_data_loaded: s.competitor_data,
        sample_data: s.sample,
        proposal: { cost_lakh: num(p.cost), expected_irr_pct: num(p.irr) },
      });
    }),
  );

  app.get(
    '/api/dashboard',
    h(async (q) => {
      const rs = await visible(q),
        no = new Set(rs.map((r) => r.request_no)),
        ts = (await db.find('Task'))
          .filter((t) => no.has(t.request_no) && t.status !== 'cancelled')
          .map((t) => view(t)),
        closed = ts.filter((t) => t.status === 'closed');
      const count = (xs, f) =>
        Object.entries(xs.reduce((o, x) => ((o[f(x)] = (o[f(x)] ?? 0) + 1), o), {}))
          .map(([k, v]) => ({ k, v }))
          .sort((a, b) => b.v - a.v);
      const live = rs.filter((r) => ['In progress', 'Returned'].includes(r.status)),
        late = new Set(ts.filter((t) => t.sla === 'overdue').map((t) => t.request_no)),
        onTime = closed.filter((t) => t.completed_at <= t.due_at).length;
      const labels = Object.fromEntries((await db.find('SlaMatrix')).map((s) => [s.sla_key, s])),
        by = {};
      closed.forEach((t) => (by[t.sla_key] ??= []).push((new Date(t.completed_at) - new Date(t.started_at)) / 864e5));
      return {
        open: live.length,
        completed: rs.filter((r) => r.status === 'Completed').length,
        delayed: live.filter((r) => late.has(r.request_no)).length,
        overdue_tasks: ts.filter((t) => t.sla === 'overdue').length,
        sla_pct: closed.length ? Math.round((onTime / closed.length) * 100) : null,
        cost_open: live.reduce((t, r) => t + (r.data.cost || 0), 0),
        by_stage: count(live, (r) => r.stages[r.stage]?.group ?? 'Other'),
        by_type: count(rs, (r) => r.type),
        by_brand: count(rs, (r) => r.brand),
        cycle: Object.entries(by).map(([k, v]) => ({
          k: labels[k]?.label ?? k,
          v: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10,
          target: labels[k]?.days,
        })),
      };
    }),
  );

  app.get(
    '/api/admin/masters',
    h(async (q) => {
      isAdmin(q);
      const o = {};
      for (const t of [...Object.keys(MASTERS), 'Delegation', 'AppUser']) o[t] = await db.find(t);
      o.audit = (await db.find('AuditLog', (a) => a.request_no === null)).reverse().slice(0, 30);
      return o;
    }),
  );
  app.put(
    '/api/admin/masters/:table/:id',
    h(async (q) => {
      isAdmin(q);
      const fields = MASTERS[q.params.table];
      if (!fields) throw fail('Unknown table', 404);
      const before = await db.get(q.params.table, (r) => String(r.ROWID) === q.params.id);
      if (!before) throw fail('Row not found', 404);
      const patch = Object.fromEntries(fields.filter((f) => q.body[f] !== undefined).map((f) => [f, q.body[f]])),
        roles = new Set((await db.find('OrgMapping')).map((m) => m.role_key)),
        ids = new Set((await db.find('AppUser')).map((u) => u.user_id));
      if (patch.chain && (!Array.isArray(patch.chain) || !patch.chain.length || patch.chain.some((r) => !roles.has(r))))
        throw fail('Every step in the chain must be a mapped role');
      if (patch.user_id && !ids.has(patch.user_id)) throw fail('Unknown user');
      if (patch.days !== undefined && !(Number(patch.days) > 0)) throw fail('SLA days must be more than zero');
      if (patch.days !== undefined) patch.days = Number(patch.days);
      if (patch.reminder_pct !== undefined && !(patch.reminder_pct > 0 && patch.reminder_pct < 100))
        throw fail('Reminder must be between 1 and 99 percent');
      const after = await db.update(q.params.table, before.ROWID, patch);
      await eng.audit(null, q.user.user_id, `${q.params.table} changed`, {
        before: Object.fromEntries(Object.keys(patch).map((k) => [k, before[k]])),
        after: patch,
      });
      return after;
    }),
  );
  app.post(
    '/api/delegations',
    h(async (q) => {
      const { user_id = q.user.user_id, delegate_id, from, to } = q.body;
      if (user_id !== q.user.user_id) isAdmin(q);
      if (!(await db.get('AppUser', { user_id: delegate_id ?? '' })) || delegate_id === user_id)
        throw fail('Choose another person as delegate');
      if (!/^\d{4}-\d\d-\d\d$/.test(from) || !/^\d{4}-\d\d-\d\d$/.test(to) || from > to)
        throw fail('Choose a valid date range');
      await eng.audit(null, q.user.user_id, 'Delegation added', { user_id, delegate_id, from, to });
      return db.insert('Delegation', { user_id, delegate_id, from, to, scope: 'All' });
    }),
  );

  app.use('/api', (_q, _r, n) => n(fail('Not found', 404)));
  const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'client', 'dist');
  if (fs.existsSync(web)) {
    // Built files carry a hash in their name, so they never change; index.html always gets checked.
    app.use('/assets', express.static(path.join(web, 'assets'), { immutable: true, maxAge: '1y' }), (_q, r) =>
      r.status(404).end(),
    );
    app.use(express.static(web, { setHeaders: (r) => r.setHeader('cache-control', 'no-cache') }));
    app.get('*', (_q, r) => r.sendFile(path.join(web, 'index.html'), { headers: { 'cache-control': 'no-cache' } }));
  }
  app.use((e, _q, r, _n) => {
    const s = e.status ?? 500;
    if (s >= 500 && !e.status) console.error(e);
    r.status(s).json({ error: e.status ? e.message : 'Something went wrong on the server' });
  });
  return app;
}
