import { lazy, Suspense, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, date, due, Err, F, lakh, Load, ROLE, Sla, Status, useForm, useMe, useName, when, type Row } from '../lib';
import { ArrowRight, ExternalLink } from 'lucide-react';
import { RoiFields, roiOf, roiStart, RoiStats } from './RoiForm';
const SiteMap = lazy(() => import('../Map'));
const ACTIONS: Record<string, string[]> = {
  Usable: ['Transfer to store', 'Sale to franchise', 'Cost centre transfer', 'Retain'],
  Scrap: ['Scrap'],
  Missing: ['Write-off'],
};
function Act({ t, r }: { t: Row; r: Row }) {
  const qc = useQueryClient(),
    [comment, setC] = useState(''),
    roi = useForm<Row>(roiStart(r.type, r.data.cost)),
    rev = useForm<Row>({ cost: r.data.cost, notes: r.data.notes ?? '' }),
    mine = r.assets.filter((a: Row) => a.category === t.category),
    as = useForm<Row>(
      Object.fromEntries(mine.map((a: Row) => [a.asset_id, { classification: a.classification, action: a.action }])),
    ),
    calc = t.form === 'roi' ? roiOf(roi.v) : null;
  const m = useMutation({
    mutationFn: (outcome: string) =>
      api(`/tasks/${t.task_id}/complete`, {
        outcome,
        comment,
        form:
          t.form === 'roi'
            ? { inputs: roi.v }
            : t.form === 'revise'
              ? rev.v
              : t.form === 'assets'
                ? { assets: mine.map((a: Row) => ({ asset_id: a.asset_id, ...as.v[a.asset_id] })) }
                : {},
      }),
    onSuccess: () => qc.invalidateQueries(),
  });
  return (
    <section className="card stack" style={{ borderColor: 'var(--blue)' }}>
      <div className="head">
        <div>
          <h2>
            Your turn:{' '}
            {t.label
              .toLowerCase()
              .replace('roi', 'ROI')
              .replace('loi', 'LOI')
              .replace(/\bit\b/, 'IT')
              .replace('boq', 'BOQ')
              .replace('erp', 'ERP')}
          </h2>
          <p className="dim">{due(t.due_at)}</p>
        </div>
        <Sla s={t.sla} />
      </div>
      {t.form === 'assets' && (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th style={{ paddingLeft: 0 }}>Asset</th>
                <th className="num">Book value</th>
                <th>Condition</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {mine.map((a: Row) => {
                const x = as.v[a.asset_id];
                return (
                  <tr key={a.asset_id}>
                    <td style={{ paddingLeft: 0 }}>{a.description}</td>
                    <td className="num">{lakh(a.wdv)}</td>
                    <td>
                      <select
                        className="inp"
                        aria-label={`Condition of ${a.description}`}
                        value={x.classification}
                        onChange={(e) =>
                          as.set({
                            [a.asset_id]: {
                              classification: e.target.value,
                              action: ACTIONS[e.target.value]?.[0] ?? '',
                            },
                          })
                        }
                      >
                        <option value="">Choose</option>
                        {Object.keys(ACTIONS).map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        className="inp"
                        aria-label={`Action for ${a.description}`}
                        value={x.action}
                        onChange={(e) => as.set({ [a.asset_id]: { ...x, action: e.target.value } })}
                      >
                        {(ACTIONS[x.classification] ?? ['']).map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {t.form === 'roi' && (
        <>
          <RoiFields v={roi.v} set={roi.set} />
          {calc && <RoiStats irr={calc.irrPct} payback={calc.payback} roi={calc.roiPct} />}
        </>
      )}
      {t.form === 'revise' && (
        <div className="form">
          <F label="Estimated cost (₹ lakh)">
            <input
              type="number"
              min="0"
              step="any"
              value={rev.v.cost}
              onChange={(e) => rev.set({ cost: e.target.value })}
            />
          </F>
          <F label="Details for the approver" full>
            <textarea value={rev.v.notes} onChange={(e) => rev.set({ notes: e.target.value })} />
          </F>
        </div>
      )}
      <F label={t.approval ? 'Comment (needed to return or reject)' : 'Comment (optional)'}>
        <textarea style={{ minHeight: 60 }} value={comment} onChange={(e) => setC(e.target.value)} />
      </F>
      <Err e={m.error} />
      <div className="actions">
        {t.approval ? (
          <>
            <button className="btn pri" disabled={m.isPending} onClick={() => m.mutate('approved')}>
              Approve
            </button>
            <button className="btn" disabled={m.isPending} onClick={() => m.mutate('returned')}>
              Return for changes
            </button>
            <button className="btn bad" disabled={m.isPending} onClick={() => m.mutate('rejected')}>
              Reject
            </button>
          </>
        ) : (
          <button className="btn pri" disabled={m.isPending} onClick={() => m.mutate('done')}>
            {t.form === 'revise' ? 'Resubmit' : t.form ? 'Submit' : 'Mark complete'}
          </button>
        )}
      </div>
    </section>
  );
}
export default function Detail() {
  const { no } = useParams(),
    me = useMe(),
    name = useName(),
    q = useQuery({ queryKey: ['request', no], queryFn: () => api<Row>(`/requests/${no}`) }),
    r = q.data;
  const groups: Row[] = [];
  r?.stages.forEach((s: Row) => {
    let g = groups.find((x) => x.name === s.group);
    if (!g) groups.push((g = { name: s.group, st: [] }));
    g.st.push(s.status);
  });
  const gs = groups
    .filter((g) => !g.st.every((x: string) => x === 'skipped'))
    .map((g) => ({
      name: g.name,
      s: g.st.includes('rejected')
        ? 'bad'
        : g.st.includes('current')
          ? 'current'
          : g.st.every((x: string) => ['done', 'skipped'].includes(x))
            ? 'done'
            : g.st.includes('done')
              ? 'current'
              : '',
    }));
  const mine = r?.tasks.filter((t: Row) => t.status === 'open' && t.assignee === me.user_id) ?? [],
    waiting = r?.tasks.filter((t: Row) => t.status === 'open') ?? [],
    site = r && (r.data.site_lat ? { lat: r.data.site_lat, lng: r.data.site_lng } : r.store),
    byId = Object.fromEntries((r?.tasks ?? []).map((t: Row) => [t.task_id, t]));
  return (
    <Load q={q}>
      {r && (
        <div className="page">
          <div className="head">
            <div>
              <p className="dim">
                {r.request_no}
                {r.parent_no && (
                  <>
                    , part of <Link to={`/requests/${r.parent_no}`}>{r.parent_no}</Link>
                  </>
                )}
              </p>
              <h1>
                {r.store_name}: {r.type.toLowerCase()}
              </h1>
              <p className="sub">
                Raised by {name(r.raised_by)} on {date(r.raised_at)}
                {r.data.cost ? `, estimated at ${lakh(r.data.cost)}` : ''}
              </p>
            </div>
            <Status s={r.status} />
          </div>
          <div className="rail" aria-label="Progress">
            {gs.map((g, i) => (
              <div key={g.name} className={g.s}>
                <i aria-hidden>{g.s === 'done' ? '✓' : i + 1}</i>
                <b>{g.name}</b>
                <span>{{ done: 'Done', current: 'In progress', bad: 'Rejected' }[g.s] ?? 'Not started'}</span>
              </div>
            ))}
          </div>
          {!mine.length && !!waiting.length && (
            <section className="next" aria-label="Who acts next">
              {waiting.map((t: Row) => (
                <div key={t.task_id}>
                  <span className="face" aria-hidden>
                    {name(t.assignee)[0]}
                  </span>
                  <p>
                    <b>{name(t.assignee)}</b> acts next: {t.label}
                    <small>
                      {ROLE[t.role_key] ?? t.role_key}. {due(t.due_at)}
                    </small>
                  </p>
                  {me.demo && (
                    <button className="btn" onClick={() => me.as(t.assignee)}>
                      Continue as {name(t.assignee).split(' ')[0]}
                      <ArrowRight size={16} aria-hidden />
                    </button>
                  )}
                </div>
              ))}
            </section>
          )}
          <div className="cols">
            <div className="stack">
              {mine.map((t: Row) => (
                <Act key={t.task_id} t={t} r={r} />
              ))}
              {r.data.children && (
                <section className="card">
                  <h2>Linked requests</h2>
                  <div className="actions">
                    {r.data.children.map((c: string, i: number) => (
                      <Link className="btn" key={c} to={`/requests/${c}`}>
                        {i ? 'Opening' : 'Closure'} {c}
                      </Link>
                    ))}
                  </div>
                </section>
              )}
              <section className="card">
                <h2>Steps</h2>
                {r.stages
                  .filter((s: Row) => s.steps.length)
                  .reverse()
                  .map((s: Row) => (
                    <div key={s.key} style={{ marginBottom: 10 }}>
                      <h3 style={{ margin: '0 0 10px' }}>{s.label}</h3>
                      <ol className="route">
                        {s.steps.map((x: Row, i: number) => {
                          const t = byId[x.task_id],
                            c =
                              x.status === 'approved' || x.status === 'done'
                                ? 'done'
                                : ['returned', 'rejected'].includes(x.status)
                                  ? 'bad'
                                  : x.status;
                          return (
                            <li key={x.key + i} className={c}>
                              <i>{c === 'done' ? '✓' : i + 1}</i>
                              <div>
                                <b>{ROLE[x.role] ?? x.role}</b> {!x.why && <span>{x.label}</span>}
                                <small>
                                  {x.status === 'skipped'
                                    ? (x.note ?? 'Not needed for this request')
                                    : x.status === 'waiting'
                                      ? 'Waiting for the step before'
                                      : `${x.assignee ? name(x.assignee) : ''}, ${x.status === 'open' ? due(t.due_at).toLowerCase() : `${x.status} ${x.completed_at ? date(x.completed_at) : ''}`}`}
                                </small>
                                {x.comment && <small>“{x.comment}”</small>}
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  ))}
              </section>
              {!!r.assets.length && (
                <section className="card flush">
                  <div className="bar">
                    <h2>Assets</h2>
                    {r.data.write_off != null && <span className="dim">Write-off {lakh(r.data.write_off)}</span>}
                  </div>
                  <div className="scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Asset</th>
                          <th>Category</th>
                          <th className="num">Book value</th>
                          <th>Condition</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {r.assets.map((a: Row) => (
                          <tr key={a.asset_id}>
                            <td>
                              {a.description}
                              <small>{a.asset_id}</small>
                            </td>
                            <td>{a.category}</td>
                            <td className="num">{lakh(a.wdv)}</td>
                            <td>{a.classification || <span className="dim">Not yet</span>}</td>
                            <td>{a.action}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </div>
            <aside className="stack">
              <section className="card">
                <h2>Request</h2>
                <dl className="kv">
                  <dt>Brand</dt>
                  <dd>{r.brand}</dd>
                  <dt>Region</dt>
                  <dd>{r.region}</dd>
                  <dt>City</dt>
                  <dd>{r.city}</dd>
                  <dt>Target date</dt>
                  <dd>{date(r.data.target_date)}</dd>
                  <dt>Store code change</dt>
                  <dd>{r.data.store_code_change ? 'Yes' : 'No'}</dd>
                  <dt>Cost centre change</dt>
                  <dd>{r.data.cc_change ? 'Yes' : 'No'}</dd>
                </dl>
                {r.data.notes && <p style={{ marginTop: 14 }}>{r.data.notes}</p>}
              </section>
              {site && (
                <section className="card flush">
                  <Suspense fallback={<div className="map small" />}>
                    <SiteMap size="small" lat={site.lat} lng={site.lng} zoom={15} />
                  </Suspense>
                  <div className="bar">
                    <span className="dim">{r.store?.approx ? 'Approximate position' : (r.store?.address ?? '')}</span>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${site.lat},${site.lng}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Google Maps <ExternalLink size={14} aria-hidden />
                    </a>
                  </div>
                </section>
              )}
              {r.roi && <RoiStats irr={r.roi.irr} payback={r.roi.payback} roi={r.roi.roi} />}
              <section className="card">
                <h2>History</h2>
                <ul className="log">
                  {r.audit.map((a: Row) => (
                    <li key={a.ROWID}>
                      <b>{a.action}</b>
                      {a.detail.task ? `: ${a.detail.task}` : ''}
                      {a.detail.to ? ` to ${ROLE[a.detail.to] ?? name(a.detail.to)}` : ''}
                      {a.detail.comment && <q>{a.detail.comment}</q>}
                      <small>
                        {name(a.actor)}, {when(a.at)}
                      </small>
                    </li>
                  ))}
                </ul>
              </section>
            </aside>
          </div>
        </div>
      )}
    </Load>
  );
}
