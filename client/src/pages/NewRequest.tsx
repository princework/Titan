import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import SiteMap from '../Map';
import StorePicker from '../StorePicker';
import { api, Err, F, ROLE, Seg, useForm, useMe, useName, type Row } from '../lib';
const TYPES = ['Opening', 'Renovation', 'Conversion', 'Relocation', 'Closure'];
export default function NewRequest() {
  const [sp] = useSearchParams(),
    nav = useNavigate(),
    qc = useQueryClient(),
    name = useName(),
    me = useMe();
  const f = useForm<Row>({
      type: TYPES.includes(sp.get('type') ?? '') ? sp.get('type') : 'Renovation',
      state: '',
      store_code: '',
      brand: '',
      region: '',
      cost: '',
      target_date: '',
      notes: '',
      store_code_change: false,
      cc_change: false,
      it_change: false,
      target_ownership: 'Franchise',
      target_format: 'High street',
      reason: 'Non-viable',
      site_name: sp.get('name') ?? '',
      site_lat: sp.get('lat') ?? '',
      site_lng: sp.get('lng') ?? '',
      lease_holder: 'Company',
      ownership: 'Company',
    }),
    v = f.v;
  const stores = useQuery({ queryKey: ['stores'], queryFn: () => api<Row[]>('/stores') }),
    all = stores.data ?? [],
    uniq = (k: string) => [...new Set<string>(all.map((s) => s[k]))].filter(Boolean).sort();
  const store = all.find((s) => s.store_code === v.store_code),
    site = v.type === 'Opening' || v.type === 'Relocation',
    existing = v.type !== 'Opening',
    brand = v.brand || uniq('brand')[0],
    region = v.region || uniq('region')[0];
  const body = useMemo(() => {
      const { state, store_code, lease_holder, ownership, site_lat, site_lng, ...o } = v;
      return {
        ...o,
        cost: Number(v.cost) || 0,
        ...(existing ? { store_code } : { brand, region, lease_holder, ownership }),
        ...(site && site_lat ? { site_lat: Number(site_lat), site_lng: Number(site_lng) } : {}),
      };
    }, [v, brand, region]),
    dq = useDeferredValue(body);
  const pv = useQuery({
    queryKey: ['preview', dq],
    queryFn: () => api<{ route: Row[]; stages: Row[] }>('/route-preview', dq),
    enabled: !!(store || (!existing && brand)),
    placeholderData: (p) => p,
  });
  const send = useMutation({
    mutationFn: () => api<Row>('/requests', body),
    onSuccess: (r) => {
      qc.invalidateQueries();
      nav(`/requests/${r.request_no}`);
    },
  });
  const yn = (k: string, label: string, hint: string) => (
    <div className="f">
      <span className="lab">{label}</span>
      <Seg
        label={label}
        value={v[k]}
        options={[
          [true, 'Yes'],
          [false, 'No'],
        ]}
        onChange={(x) => f.set({ [k]: x })}
      />
      <small style={{ display: 'block', marginTop: 4 }}>{hint}</small>
    </div>
  );
  if (!me.can_raise)
    return (
      <div className="page">
        <div>
          <h1>{v.type}: who is raising it?</h1>
          <p className="sub">
            Requests start with a Regional Business Manager or Business Development. Pick one to continue as that
            person.
          </p>
        </div>
        <div className="who">
          {Object.entries(me.people)
            .filter(([, p]) => /^RBM|Business Development/.test(p.title))
            .map(([id, p]) => (
              <button key={id} onClick={() => me.as(id)}>
                <b>{p.name}</b>
                <span>{p.title.replace('RBM', 'Regional Business Manager')}</span>
              </button>
            ))}
        </div>
      </div>
    );
  return (
    <div className="page">
      <div>
        <h1>New request</h1>
        <p className="sub">
          The form changes with the request type. The approval route on the right is worked out from the live approval
          matrix.
        </p>
      </div>
      <div className="cols">
        <form
          className="card stack"
          onSubmit={(e) => {
            e.preventDefault();
            send.mutate();
          }}
        >
          <Seg
            label="Request type"
            value={v.type}
            options={TYPES.map((t) => [t, t])}
            onChange={(type) => f.set({ type })}
          />
          <div className="form">
            {existing ? (
              <>
                <F label="State">
                  <select value={v.state} onChange={(e) => f.set({ state: e.target.value, store_code: '' })}>
                    <option value="">All states</option>
                    {uniq('state').map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </F>
                <StorePicker
                  stores={all.filter((s) => !v.state || s.state === v.state)}
                  value={v.store_code}
                  onChange={(store_code) => f.set({ store_code })}
                />
                {store && (
                  <p className="full dim">
                    {store.brand}, {store.city}, {store.region}. {store.ownership} store
                    {store.ownership_known === false ? ' (ownership not in the list, assumed)' : ''}, lease held by{' '}
                    {store.lease_holder.toLowerCase()}.
                  </p>
                )}
              </>
            ) : (
              <>
                <F label="Brand">
                  <select value={brand} onChange={(e) => f.set({ brand: e.target.value })}>
                    {uniq('brand').map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </F>
                <F label="Region">
                  <select value={region} onChange={(e) => f.set({ region: e.target.value })}>
                    {uniq('region').map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </F>
                <F label="Ownership">
                  <select value={v.ownership} onChange={(e) => f.set({ ownership: e.target.value })}>
                    <option>Company</option>
                    <option>Franchise</option>
                  </select>
                </F>
                <F label="Lease held by">
                  <select value={v.lease_holder} onChange={(e) => f.set({ lease_holder: e.target.value })}>
                    <option>Company</option>
                    <option>Franchise</option>
                  </select>
                </F>
              </>
            )}
            {site && (
              <>
                <F label="New site name" full>
                  <input
                    required
                    value={v.site_name}
                    onChange={(e) => f.set({ site_name: e.target.value })}
                    placeholder="Market or mall, city"
                  />
                </F>
                <F label="Latitude">
                  <input
                    required
                    inputMode="decimal"
                    value={v.site_lat}
                    onChange={(e) => f.set({ site_lat: e.target.value })}
                  />
                </F>
                <F label="Longitude">
                  <input
                    required
                    inputMode="decimal"
                    value={v.site_lng}
                    onChange={(e) => f.set({ site_lng: e.target.value })}
                  />
                </F>
                <div className="full">
                  <SiteMap
                    size="small"
                    stores={all}
                    lat={Number(v.site_lat) || undefined}
                    lng={Number(v.site_lng) || undefined}
                    onPick={(a, b) => f.set({ site_lat: a, site_lng: b })}
                  />
                  <p className="dim" style={{ marginTop: 6 }}>
                    Click the map to set the site.
                  </p>
                </div>
              </>
            )}
            {v.type !== 'Closure' && (
              <F label="Estimated cost (₹ lakh)" hint="Sets how far the approval climbs">
                <input
                  required
                  type="number"
                  min="0.1"
                  step="any"
                  value={v.cost}
                  onChange={(e) => f.set({ cost: e.target.value })}
                />
              </F>
            )}
            <F label={v.type === 'Closure' ? 'Closure date' : 'Target date'}>
              <input
                required
                type="date"
                value={v.target_date}
                onChange={(e) => f.set({ target_date: e.target.value })}
              />
            </F>
            {v.type === 'Conversion' && (
              <>
                <F label="Convert to">
                  <select value={v.target_ownership} onChange={(e) => f.set({ target_ownership: e.target.value })}>
                    <option>Franchise</option>
                    <option>Company</option>
                  </select>
                </F>
                <F label="Target format">
                  <select value={v.target_format} onChange={(e) => f.set({ target_format: e.target.value })}>
                    <option>High street</option>
                    <option>Mall</option>
                    <option>Shop-in-shop</option>
                  </select>
                </F>
              </>
            )}
            {v.type === 'Closure' && (
              <F label="Reason">
                <select value={v.reason} onChange={(e) => f.set({ reason: e.target.value })}>
                  <option>Non-viable</option>
                  <option>Lease expiry</option>
                </select>
              </F>
            )}
            <F label={v.type === 'Renovation' ? 'What needs renovating' : 'Details for the approver'} full>
              <textarea value={v.notes} onChange={(e) => f.set({ notes: e.target.value })} />
            </F>
            {v.type !== 'Relocation' && (
              <>
                {yn('store_code_change', 'Store code change?', 'Yes adds IT and ERP tasks')}
                {yn('cc_change', 'Cost centre change?', 'Yes adds finance and asset tasks')}
                {v.type !== 'Closure' && yn('it_change', 'New IT equipment?', 'Yes adds IT procurement')}
              </>
            )}
          </div>
          <Err e={send.error} />
          <div className="actions">
            <button className="btn pri" disabled={send.isPending || (existing && !store)}>
              {send.isPending ? 'Submitting…' : 'Submit request'}
            </button>
          </div>
        </form>
        <aside className="stack">
          <section className="card">
            <h2>Approval route</h2>
            {pv.error ? (
              <Err e={pv.error} />
            ) : pv.data ? (
              <ol className="route">
                {pv.data.route.map((r, i) => (
                  <li key={r.role} className={r.skipped ? 'skipped' : ''}>
                    <i>{i + 1}</i>
                    <div>
                      <b>{ROLE[r.role] ?? r.role}</b>
                      <small>
                        {r.skipped
                          ? 'You raise the request, so no approval is needed here'
                          : `${name(r.user)}${r.added ? `. ${r.why}` : ''}`}
                      </small>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="dim">Choose a store to see who approves this.</p>
            )}
          </section>
          {pv.data && (
            <section className="card">
              <h2>What happens next</h2>
              <ul className="plain">
                {pv.data.stages
                  .filter((s) => s.runs)
                  .map((s) => (
                    <li key={s.key}>{s.label}</li>
                  ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
