import { STORE_LIFECYCLE_V1 } from './definition.js';
import { test, factsOf, resolveChain, resolveAssignee, addBusinessDays } from './rules.js';
import { calcRoi } from '../shared/roi.js';
import { sampleAssets } from '../seed/assets.js';

export const TYPES = ['Opening', 'Renovation', 'Conversion', 'Closure', 'Relocation'];
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });

export class Engine {
  constructor(db, clock = () => new Date()) {
    this.db = db;
    this.clock = clock;
    this.lock = Promise.resolve();
  }
  // One writer at a time in this process. Phase 2 replaces this with row version checks in Data Store.
  run(fn) {
    const p = this.lock.then(fn);
    this.lock = p.catch(() => {});
    return p;
  }
  audit(request_no, actor, action, detail = {}, task_id = null) {
    return this.db.insert('AuditLog', { request_no, task_id, actor, action, detail, at: this.clock().toISOString() });
  }
  async definition(version) {
    return (await this.db.get('ProcessDefinition', { process_key: 'store_lifecycle', version })) ?? STORE_LIFECYCLE_V1;
  }
  async latest() {
    const d = await this.db.find('ProcessDefinition', { process_key: 'store_lifecycle', status: 'published' });
    return d.sort((a, b) => b.version - a.version)[0] ?? STORE_LIFECYCLE_V1;
  }

  create(input, user) {
    const { decision_approved, ...safe } = input;
    return this.run(() => this._create(safe, user));
  } // callers can never skip the decision
  async _create(input, user, parent = null) {
    const { type } = input;
    if (!TYPES.includes(type)) throw fail('Choose a request type');
    const data = normalise(input);
    let store = null;
    if (type !== 'Opening') {
      store = await this.db.get('Store', { store_code: input.store_code });
      if (!store) throw fail('Choose a store from the list');
    }
    if (type === 'Opening' || type === 'Relocation') {
      if (!input.site_name?.trim()) throw fail('Enter a name for the new site');
      if (!inIndia(input.site_lat, input.site_lng)) throw fail('Pick the new site on the map');
      if (type === 'Opening' && (!input.brand || !input.region)) throw fail('Choose a brand and region');
    }
    if (!(data.cost > 0) && type !== 'Closure') throw fail('Enter the estimated cost in lakh');
    if (!input.target_date) throw fail('Choose a target date');
    const def = await this.latest();
    const n = 1 + (await this.db.find('Request')).reduce((m, r) => Math.max(m, +r.request_no.slice(4)), 400);
    const req = await this.db.insert('Request', {
      request_no: `SLM-${String(n).padStart(4, '0')}`,
      type,
      store_code: store?.store_code ?? null,
      store_name: type === 'Opening' ? input.site_name.trim() : store.name,
      brand: store?.brand ?? input.brand,
      region: store?.region ?? input.region,
      sub_region: store?.sub_region ?? input.sub_region ?? 'All',
      city: store?.city ?? input.city ?? '',
      status: 'In progress',
      process_version: def.version,
      stage: -1,
      parent_no: parent,
      raised_by: user,
      raised_at: this.clock().toISOString(),
      data: { lease_holder: store?.lease_holder, ownership: store?.ownership, ...data },
      stages: def.stages.map((s) => ({ key: s.key, label: s.label, group: s.group, status: 'pending', steps: [] })),
    });
    await this.audit(req.request_no, user, 'Request raised', { type, cost: data.cost });
    await this.next(req, def);
    return this.db.get('Request', { request_no: req.request_no });
  }

  save(req) {
    const { ROWID, ...rest } = req;
    return this.db.update('Request', ROWID, rest);
  }

  async next(req, def) {
    for (;;) {
      req.stage += 1;
      const s = def.stages[req.stage];
      if (!s) {
        req.status = 'Completed';
        req.completed_at = this.clock().toISOString();
        await this.save(req);
        await this.audit(req.request_no, 'system', 'Request completed');
        if (req.parent_no) await this.childDone(req.parent_no);
        return;
      }
      if (!test(s.when, factsOf(req))) {
        req.stages[req.stage].status = 'skipped';
        continue;
      }
      if (await this.start(req, s)) return;
    }
  }

  /** Starts a stage. Returns true when it is waiting on people or child requests. */
  async start(req, s) {
    const st = req.stages[req.stage];
    st.status = 'current';
    st.steps = [];
    if (s.onStart === 'load_assets' && !(await this.db.find('Asset', { request_no: req.request_no })).length)
      for (const a of sampleAssets(req.request_no)) await this.db.insert('Asset', a);
    if (s.children) {
      await this.save(req);
      if (!req.data.children) {
        const base = { target_date: req.data.target_date, decision_approved: true };
        const c = await this._create(
          { ...base, type: 'Closure', store_code: req.store_code, reason: 'Relocation', cost: 0 },
          req.raised_by,
          req.request_no,
        );
        const o = await this._create(
          {
            ...base,
            type: 'Opening',
            site_name: req.data.site_name,
            site_lat: req.data.site_lat,
            site_lng: req.data.site_lng,
            brand: req.brand,
            region: req.region,
            sub_region: req.sub_region,
            city: req.city,
            cost: req.data.cost,
            it_change: true,
          },
          req.raised_by,
          req.request_no,
        );
        req.data.children = [c.request_no, o.request_no];
        await this.save(req);
        await this.audit(req.request_no, 'system', 'Linked requests created', { children: req.data.children });
      }
      return true;
    }
    const facts = factsOf(req);
    for (const step of s.steps) {
      if (step.chain)
        for (const c of await resolveChain(this.db, step.chain, facts))
          st.steps.push({
            key: `${step.key}_${c.role}`,
            label: `${step.label} approval`,
            role: c.role,
            sla: step.sla,
            approval: true,
            why: c.why,
            status: 'waiting',
          });
      else
        st.steps.push({
          key: step.key,
          label: step.label,
          role: step.role,
          sla: step.sla,
          form: step.form,
          category: step.category,
          approval: !!step.approval,
          status: test(step.when, facts) ? 'waiting' : 'skipped',
        });
    }
    const waiting = await this.open(req, s);
    await this.save(req);
    if (!waiting) st.status = 'done';
    return waiting;
  }

  /** Opens the next waiting step, or all of them in a parallel stage. */
  async open(req, s) {
    const st = req.stages[req.stage];
    for (const step of st.steps) {
      if (step.status === 'open') {
        if (!s.parallel) return true;
        continue;
      }
      if (step.status !== 'waiting') continue;
      const a = await resolveAssignee(this.db, step.role, req, this.clock());
      // Nobody approves their own request.
      if (step.approval && a.user === req.raised_by) {
        step.status = 'skipped';
        step.note = 'Raised by this person';
        step.assignee = a.user;
        continue;
      }
      const t = await this.task(req, step, a);
      Object.assign(step, { status: 'open', task_id: t.task_id, assignee: a.user });
      if (!s.parallel) return true;
    }
    return st.steps.some((x) => x.status === 'open');
  }

  async task(req, step, a) {
    const sla = (await this.db.get('SlaMatrix', { sla_key: step.sla })) ?? {
      days: 3,
      reminder_pct: 75,
      business_days_only: true,
    };
    const start = this.clock(),
      due = await addBusinessDays(this.db, start, sla.days, sla.business_days_only);
    const n = 1 + (await this.db.find('Task')).length;
    const t = await this.db.insert('Task', {
      task_id: `T-${String(n).padStart(5, '0')}`,
      request_no: req.request_no,
      stage_key: req.stages[req.stage].key,
      step_key: step.key,
      label: step.label,
      role_key: step.role,
      form: step.form ?? null,
      category: step.category ?? null,
      approval: !!step.approval,
      assignee: a.user,
      delegated_from: a.from ?? null,
      status: 'open',
      sla_key: step.sla,
      started_at: start.toISOString(),
      due_at: due.toISOString(),
      remind_at: new Date(+start + ((due - start) * sla.reminder_pct) / 100).toISOString(),
      reminded: false,
      escalation: 0,
    });
    await this.audit(
      req.request_no,
      'system',
      a.unmapped ? 'No user mapped, sent to admin' : 'Task assigned',
      { task: step.label, to: a.user, delegated_from: a.from },
      t.task_id,
    );
    return t;
  }

  complete(task_id, body, user) {
    return this.run(() => this._complete(task_id, body, user));
  }
  async _complete(task_id, { outcome = 'done', comment = '', form = {} }, user) {
    const task = await this.db.get('Task', { task_id });
    if (!task) throw fail('Task not found', 404);
    if (task.status !== 'open') throw fail('This task is already closed', 409);
    if (task.assignee !== user) throw fail('This task is assigned to someone else', 403);
    const allowed = task.approval ? ['approved', 'returned', 'rejected'] : ['done'];
    if (!allowed.includes(outcome)) throw fail(`Outcome must be one of: ${allowed.join(', ')}`);
    if (['returned', 'rejected'].includes(outcome) && !comment.trim())
      throw fail('Add a comment so the requester knows why');
    const req = await this.db.get('Request', { request_no: task.request_no }),
      def = await this.definition(req.process_version);
    const s = def.stages[req.stage],
      st = req.stages[req.stage];
    if (task.form === 'assets') await this.saveAssets(req, task, form);
    if (task.form === 'roi') await this.saveRoi(req, form, user);
    if (task.form === 'revise') {
      const d = normalise({ ...req.data, ...pick(form, ['cost', 'notes', 'target_date']) });
      Object.assign(req.data, d);
    }
    await this.db.update('Task', task.ROWID, {
      status: 'closed',
      outcome,
      comment,
      completed_by: user,
      completed_at: this.clock().toISOString(),
    });
    await this.audit(
      req.request_no,
      user,
      { approved: 'Approved', returned: 'Returned for changes', rejected: 'Rejected', done: 'Completed' }[outcome],
      { task: task.label, comment },
      task_id,
    );

    if (task.form === 'revise') {
      req.status = 'In progress';
      const back = def.stages.findIndex((x) => x.key === (s.restartFrom ?? s.key));
      for (let i = back; i <= req.stage; i++) req.stages[i].status = 'pending';
      req.stage = back - 1;
      await this.next(req, def);
      return this.db.get('Request', { request_no: req.request_no });
    }
    const step = st.steps.find((x) => x.task_id === task_id);
    Object.assign(step, {
      status: outcome === 'done' ? 'done' : outcome,
      completed_at: this.clock().toISOString(),
      comment,
    });
    if (outcome === 'rejected' || outcome === 'returned') {
      for (const o of await this.db.find('Task', { request_no: req.request_no, status: 'open' }))
        await this.db.update('Task', o.ROWID, { status: 'cancelled' });
      for (const x of st.steps) if (x.status === 'open') x.status = 'waiting';
      if (outcome === 'rejected') {
        req.status = 'Rejected';
        st.status = 'rejected';
      } else {
        req.status = 'Returned';
        const t = await this.task(
          req,
          { key: 'revise', label: 'Revise and resubmit', role: 'REQUESTER', sla: 'DECISION_APPROVAL', form: 'revise' },
          { user: req.raised_by },
        );
        st.steps.push({
          key: 'revise',
          label: 'Revise and resubmit',
          role: 'REQUESTER',
          status: 'open',
          task_id: t.task_id,
          assignee: req.raised_by,
        });
      }
      await this.save(req);
    } else if (await this.open(req, s)) await this.save(req);
    else {
      if (s.onComplete === 'compute_writeoff') {
        const lines = await this.db.find('Asset', { request_no: req.request_no });
        req.data.write_off = round(
          lines.filter((a) => ['Scrap', 'Missing'].includes(a.classification)).reduce((t, a) => t + a.wdv, 0),
        );
      }
      st.status = 'done';
      await this.next(req, def);
    }
    return this.db.get('Request', { request_no: req.request_no });
  }

  async saveAssets(req, task, form) {
    const lines = await this.db.find('Asset', { request_no: req.request_no, category: task.category });
    const given = Object.fromEntries((form.assets ?? []).map((a) => [a.asset_id, a]));
    const ACTIONS = {
      Usable: ['Transfer to store', 'Sale to franchise', 'Cost centre transfer', 'Retain'],
      Scrap: ['Scrap'],
      Missing: ['Write-off'],
    };
    for (const l of lines) {
      const g = given[l.asset_id];
      if (!ACTIONS[g?.classification]) throw fail(`Classify every asset. ${l.description} is missing.`);
      if (!ACTIONS[g.classification].includes(g.action)) throw fail(`Choose a valid action for ${l.description}`);
    }
    for (const l of lines)
      await this.db.update('Asset', l.ROWID, pick(given[l.asset_id], ['classification', 'action']));
  }
  async saveRoi(req, form, user) {
    let result;
    const inputs = { ...form.inputs, capex: form.inputs?.capex, mode: req.type === 'Opening' ? 'full' : 'incremental' };
    try {
      result = calcRoi(inputs);
    } catch (e) {
      throw fail(e.message);
    }
    const version = 1 + (await this.db.find('RoiModel', { request_no: req.request_no })).length;
    await this.db.insert('RoiModel', {
      request_no: req.request_no,
      version,
      inputs,
      irr: result.irrPct,
      payback: result.payback,
      roi: result.roiPct,
      by: user,
      at: this.clock().toISOString(),
    });
    Object.assign(req.data, { irr: result.irrPct ?? -999, capex: Number(inputs.capex) });
  }
  async childDone(parentNo) {
    const p = await this.db.get('Request', { request_no: parentNo });
    if (!p?.data.children) return;
    const kids = await this.db.find('Request', (r) => p.data.children.includes(r.request_no));
    if (kids.every((k) => k.status === 'Completed')) {
      p.stages[p.stage].status = 'done';
      await this.next(p, await this.definition(p.process_version));
    }
  }

  reassign(task_id, to, user) {
    return this.run(async () => {
      const t = await this.db.get('Task', { task_id });
      if (!t || t.status !== 'open') throw fail('Open task not found', 404);
      const u = await this.db.get('AppUser', { user_id: to });
      if (u?.status !== 'active') throw fail('Choose an active user');
      const req = await this.db.get('Request', { request_no: t.request_no });
      if (t.approval && to === req.raised_by) throw fail('The requester cannot approve their own request');
      await this.db.update('Task', t.ROWID, { assignee: to, delegated_from: null });
      const step = req.stages[req.stage].steps.find((x) => x.task_id === task_id);
      if (step) {
        step.assignee = to;
        await this.save(req);
      }
      await this.audit(t.request_no, user, 'Reassigned', { task: t.label, from: t.assignee, to }, task_id);
      return this.db.get('Task', { task_id });
    });
  }

  /** Idempotent. Catalyst Cron calls this every 15 minutes. */
  slaTick() {
    return this.run(async () => {
      const now = this.clock(),
        out = { reminders: 0, escalations: 0 };
      for (const t of await this.db.find('Task', { status: 'open' })) {
        const sla = (await this.db.get('SlaMatrix', { sla_key: t.sla_key })) ?? {};
        const over = (now - new Date(t.due_at)) / 864e5;
        const level = over <= 0 ? 0 : over > 1 ? 2 : 1;
        if (!level && !t.reminded && now >= new Date(t.remind_at)) {
          await this.db.update('Task', t.ROWID, { reminded: true });
          await this.audit(t.request_no, 'system', 'Reminder sent', { task: t.label, to: t.assignee }, t.task_id);
          out.reminders++;
        }
        for (let l = t.escalation + 1; l <= level; l++) {
          await this.db.update('Task', t.ROWID, { escalation: l });
          await this.audit(
            t.request_no,
            'system',
            `Escalated to level ${l}`,
            { task: t.label, to: sla[`esc${l}_role`] ?? 'NSM' },
            t.task_id,
          );
          out.escalations++;
        }
      }
      return out;
    });
  }

  /** Same rules as the live engine, so the preview is the route the request will take. */
  async preview(input, user) {
    const data = normalise(input),
      store = input.store_code ? await this.db.get('Store', { store_code: input.store_code }) : null;
    const req = {
      type: input.type,
      brand: store?.brand ?? input.brand,
      region: store?.region ?? input.region,
      sub_region: store?.sub_region ?? 'All',
      data: { lease_holder: store?.lease_holder, ownership: store?.ownership, ...data },
    };
    const facts = factsOf(req),
      route = [];
    for (const c of await resolveChain(this.db, 'STORE_DECISION', facts)) {
      const a = await resolveAssignee(this.db, c.role, req, this.clock());
      route.push({ ...c, user: a.user, skipped: a.user === user });
    }
    const def = await this.latest();
    return {
      route,
      stages: def.stages
        .filter((s) => s.key !== 'decision' && s.key !== 'writeoff')
        .map((s) => ({ key: s.key, label: s.label, runs: test(s.when, facts) })),
    };
  }
}
const pick = (o, ks) => Object.fromEntries(ks.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));
const round = (n) => Math.round(n * 100) / 100;
export const inIndia = (lat, lng) =>
  Number(lat) >= 6 && Number(lat) <= 37.5 && Number(lng) >= 68 && Number(lng) <= 97.5;
function normalise(i) {
  const o = pick(i, [
    'notes',
    'target_date',
    'target_format',
    'target_ownership',
    'reason',
    'site_name',
    'lease_holder',
    'ownership',
    'decision_approved',
  ]);
  o.cost = Number(i.cost) || 0;
  for (const k of ['store_code_change', 'cc_change', 'it_change']) o[k] = i[k] === true;
  if (i.site_lat !== undefined && i.site_lat !== null) {
    o.site_lat = Number(i.site_lat);
    o.site_lng = Number(i.site_lng);
  }
  return o;
}
