import jsonLogic from 'json-logic-js';
export const test = (cond, facts) => (cond ? !!jsonLogic.apply(cond, facts) : true);
export const factsOf = (req) => ({ ...req.data, type: req.type, brand: req.brand, region: req.region });

/** Expand an approval chain from the matrix: the first matching base row plus every matching append row. */
export async function resolveChain(db, workflow, facts) {
  const rows = (await db.find('ApprovalMatrix', { workflow, active: true })).sort((a, b) => a.priority - b.priority);
  const base = rows.find((r) => r.mode === 'base' && test(r.condition, facts));
  if (!base)
    throw Object.assign(new Error(`No approval rule matches ${workflow}. Add a row in Masters & routing.`), {
      status: 409,
    });
  const out = base.chain.map((role) => ({ role, why: base.reason }));
  for (const r of rows.filter((x) => x.mode === 'append' && test(x.condition, facts)))
    for (const role of r.chain) if (!out.some((o) => o.role === role)) out.push({ role, why: r.reason, added: true });
  return out;
}

const FIELDS = ['brand', 'region', 'sub_region'];
/** Most specific org-mapping row wins. "All" is a wildcard. Then delegation, then backup, then the admin queue. */
export async function resolveAssignee(db, role, req, now) {
  const day = now.toISOString().slice(0, 10);
  const rows = (await db.find('OrgMapping', { role_key: role }))
    .filter(
      (r) =>
        (!r.effective_from || r.effective_from <= day) &&
        (!r.effective_to || r.effective_to >= day) &&
        FIELDS.every((f) => r[f] === 'All' || r[f] === req[f]),
    )
    .map((r) => ({ r, score: FIELDS.filter((f) => r[f] !== 'All').length }))
    .sort((a, b) => b.score - a.score || String(b.r.effective_from).localeCompare(String(a.r.effective_from)));
  const users = Object.fromEntries((await db.find('AppUser')).map((u) => [u.user_id, u]));
  const active = (id) => users[id]?.status === 'active';
  const hit = rows[0]?.r;
  let user = hit && active(hit.user_id) ? hit.user_id : hit && active(hit.backup_user_id) ? hit.backup_user_id : null;
  if (!user) return { user: 'admin', from: null, unmapped: true };
  const d = (await db.find('Delegation', { user_id: user })).find(
    (x) => x.from <= day && x.to >= day && active(x.delegate_id),
  );
  return d ? { user: d.delegate_id, from: user } : { user, from: null };
}

export async function addBusinessDays(db, start, days, businessOnly = true) {
  const d = new Date(start);
  if (!businessOnly) return new Date(d.getTime() + days * 864e5);
  const hol = new Set((await db.find('Holiday')).map((h) => h.date));
  const ist = (x) => new Date(x.getTime() + 5.5 * 36e5); // weekends and holidays are judged in IST
  let left = days;
  while (left > 0) {
    d.setTime(d.getTime() + 864e5);
    const w = ist(d).getUTCDay();
    if (w !== 0 && w !== 6 && !hol.has(ist(d).toISOString().slice(0, 10))) left--;
  }
  return d;
}
