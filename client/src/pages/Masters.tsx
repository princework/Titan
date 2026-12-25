import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, date, Err, F, Load, ROLE, Seg, useForm, useName, when, type Row } from '../lib';
export default function Masters() {
  const qc = useQueryClient(),
    name = useName(),
    [tab, setTab] = useState('ApprovalMatrix'),
    q = useQuery({ queryKey: ['masters'], queryFn: () => api<Record<string, Row[]>>('/admin/masters') }),
    m = q.data,
    ok = () => qc.invalidateQueries();
  const put = useMutation({
      mutationFn: ({ t, id, p }: { t: string; id: number; p: Row }) => api(`/admin/masters/${t}/${id}`, p, 'PUT'),
      onSuccess: ok,
    }),
    dl = useForm<Row>({ user_id: '', delegate_id: '', from: '', to: '' }),
    add = useMutation({ mutationFn: () => api('/delegations', dl.v), onSuccess: ok });
  const roles = [...new Set<string>((m?.OrgMapping ?? []).map((r) => r.role_key))],
    users = m?.AppUser.filter((u) => u.status === 'active') ?? [],
    opts = users.map((u) => (
      <option key={u.user_id} value={u.user_id}>
        {u.name}, {u.title}
      </option>
    ));
  return (
    <div className="page">
      <div>
        <h1>Masters &amp; routing</h1>
        <p className="sub">
          Changes apply to the next step or request straight away, with no code release. Every change is logged.
        </p>
      </div>
      <div>
        <Seg
          label="Master"
          value={tab}
          options={[
            ['ApprovalMatrix', 'Approval matrix'],
            ['OrgMapping', 'People and roles'],
            ['SlaMatrix', 'Time limits'],
            ['Delegation', 'Delegation'],
            ['audit', 'Change log'],
          ]}
          onChange={setTab}
        />
      </div>
      <Err e={put.error} />
      <Load q={q}>
        {m && (
          <section className="card flush">
            <div className="scroll">
              <table>
                {tab === 'ApprovalMatrix' && (
                  <>
                    <thead>
                      <tr>
                        <th>Workflow</th>
                        <th>Applies when</th>
                        <th>Approval chain</th>
                        <th>Active</th>
                      </tr>
                    </thead>
                    <tbody>
                      {m.ApprovalMatrix.map((r) => (
                        <tr key={r.ROWID}>
                          <td>
                            {
                              { STORE_DECISION: 'Store decision', ROI: 'ROI', ASSET_WRITE_OFF: 'Asset write-off' }[
                                r.workflow as string
                              ]
                            }
                          </td>
                          <td>
                            {r.label}
                            {r.mode === 'append' && <small>Added to the base chain</small>}
                          </td>
                          <td>
                            <div className="actions" style={{ gap: 6 }}>
                              {r.chain.map((c: string, i: number) => (
                                <button
                                  key={c}
                                  className="btn sm"
                                  title="Remove this step"
                                  disabled={r.chain.length < 2}
                                  onClick={() =>
                                    put.mutate({
                                      t: 'ApprovalMatrix',
                                      id: r.ROWID,
                                      p: { chain: r.chain.filter((_: string, j: number) => j !== i) },
                                    })
                                  }
                                >
                                  {ROLE[c]} ×
                                </button>
                              ))}
                              <select
                                className="inp"
                                style={{ width: 150, padding: '3px 8px' }}
                                aria-label={`Add a step to ${r.label}`}
                                value=""
                                onChange={(e) =>
                                  put.mutate({
                                    t: 'ApprovalMatrix',
                                    id: r.ROWID,
                                    p: { chain: [...r.chain, e.target.value] },
                                  })
                                }
                              >
                                <option value="">Add step</option>
                                {roles
                                  .filter((x) => !r.chain.includes(x))
                                  .map((x) => (
                                    <option key={x} value={x}>
                                      {ROLE[x]}
                                    </option>
                                  ))}
                              </select>
                            </div>
                          </td>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`${r.label} active`}
                              checked={r.active}
                              onChange={(e) =>
                                put.mutate({ t: 'ApprovalMatrix', id: r.ROWID, p: { active: e.target.checked } })
                              }
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </>
                )}
                {tab === 'OrgMapping' && (
                  <>
                    <thead>
                      <tr>
                        <th>Role</th>
                        <th>Brand</th>
                        <th>Region</th>
                        <th>Person</th>
                        <th>Backup</th>
                      </tr>
                    </thead>
                    <tbody>
                      {m.OrgMapping.map((r) => (
                        <tr key={r.ROWID}>
                          <td>{ROLE[r.role_key]}</td>
                          <td>{r.brand}</td>
                          <td>{r.region}</td>
                          {['user_id', 'backup_user_id'].map((k) => (
                            <td key={k}>
                              <select
                                className="inp"
                                aria-label={`${k === 'user_id' ? 'Person' : 'Backup'} for ${ROLE[r.role_key]}`}
                                value={r[k]}
                                onChange={(e) =>
                                  put.mutate({ t: 'OrgMapping', id: r.ROWID, p: { [k]: e.target.value } })
                                }
                              >
                                {opts}
                              </select>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </>
                )}
                {tab === 'SlaMatrix' && (
                  <>
                    <thead>
                      <tr>
                        <th>Step</th>
                        <th>Days allowed</th>
                        <th>Reminder at</th>
                        <th>First escalation</th>
                        <th>Second escalation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {m.SlaMatrix.map((r) => (
                        <tr key={r.ROWID}>
                          <td>
                            {r.label}
                            <small>{r.business_days_only ? 'Business days' : 'Calendar days'}</small>
                          </td>
                          <td>
                            <input
                              className="inp"
                              style={{ width: 80 }}
                              type="number"
                              min="1"
                              aria-label={`Days for ${r.label}`}
                              defaultValue={r.days}
                              onBlur={(e) =>
                                +e.target.value !== r.days &&
                                put.mutate({ t: 'SlaMatrix', id: r.ROWID, p: { days: +e.target.value } })
                              }
                            />
                          </td>
                          <td>{r.reminder_pct}%</td>
                          <td>{ROLE[r.esc1_role]}</td>
                          <td>{ROLE[r.esc2_role]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </>
                )}
                {tab === 'Delegation' && (
                  <>
                    <thead>
                      <tr>
                        <th>Person</th>
                        <th>Covered by</th>
                        <th>From</th>
                        <th>To</th>
                      </tr>
                    </thead>
                    <tbody>
                      {m.Delegation.map((r) => (
                        <tr key={r.ROWID}>
                          <td>{name(r.user_id)}</td>
                          <td>{name(r.delegate_id)}</td>
                          <td>{date(r.from)}</td>
                          <td>{date(r.to)}</td>
                        </tr>
                      ))}
                      {!m.Delegation.length && (
                        <tr>
                          <td colSpan={4} className="dim">
                            No one is covering for anyone.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </>
                )}
                {tab === 'audit' && (
                  <>
                    <thead>
                      <tr>
                        <th>Change</th>
                        <th>Before</th>
                        <th>After</th>
                        <th>By</th>
                      </tr>
                    </thead>
                    <tbody>
                      {m.audit.map((a) => (
                        <tr key={a.ROWID}>
                          <td>{a.action}</td>
                          <td>
                            <small>{JSON.stringify(a.detail.before ?? '')}</small>
                          </td>
                          <td>
                            <small>{JSON.stringify(a.detail.after ?? a.detail)}</small>
                          </td>
                          <td>
                            {name(a.actor)}
                            <small>{when(a.at)}</small>
                          </td>
                        </tr>
                      ))}
                      {!m.audit.length && (
                        <tr>
                          <td colSpan={4} className="dim">
                            No changes yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </>
                )}
              </table>
            </div>
          </section>
        )}
      </Load>
      {tab === 'Delegation' && (
        <form
          className="card stack"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <h2 style={{ margin: 0 }}>Add cover</h2>
          <div className="form">
            <F label="Person away">
              <select required value={dl.v.user_id} onChange={(e) => dl.set({ user_id: e.target.value })}>
                <option value="">Choose</option>
                {opts}
              </select>
            </F>
            <F label="Covered by">
              <select required value={dl.v.delegate_id} onChange={(e) => dl.set({ delegate_id: e.target.value })}>
                <option value="">Choose</option>
                {opts}
              </select>
            </F>
            <F label="From">
              <input required type="date" value={dl.v.from} onChange={(e) => dl.set({ from: e.target.value })} />
            </F>
            <F label="To">
              <input required type="date" value={dl.v.to} onChange={(e) => dl.set({ to: e.target.value })} />
            </F>
          </div>
          <p className="dim">New tasks go to the person covering. Tasks already open stay where they are.</p>
          <Err e={add.error} />
          <div>
            <button className="btn pri">Add cover</button>
          </div>
        </form>
      )}
    </div>
  );
}
