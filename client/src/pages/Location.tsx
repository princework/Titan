import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { categoryOf } from '@shared/brands.js';
import SiteMap, { Legend } from '../Map';
import StorePicker from '../StorePicker';
import { api, Bars, Err, F, Seg, useMe, type Row } from '../lib';
const V: Record<string, [string, string]> = {
  supports: ['ok', 'Supports the site'],
  mixed: ['warn', 'Mixed'],
  does_not_support: ['bad', 'Does not support the site'],
};
export default function Location() {
  const me = useMe(),
    nav = useNavigate(),
    stores = useQuery({ queryKey: ['stores'], queryFn: () => api<Row[]>('/stores') }),
    [sp] = useSearchParams(),
    [code, setCode] = useState(sp.get('store') ?? ''),
    [cat, setCat] = useState('All'),
    [pt, setPt] = useState<{ lat: number; lng: number } | null>(null),
    [radius, setR] = useState(3),
    [brand, setB] = useState('Tanishq'),
    [p, setP] = useState({ cost: '', irr: '' });
  const s = stores.data?.find((x) => x.store_code === code),
    at = pt ?? s,
    key = pt ? { ...pt, brand, radius } : { store_code: code, radius };
  const q = useQuery({
      queryKey: ['loc', key],
      queryFn: () => api<Row>(`/location?${new URLSearchParams(key as any)}`),
      enabled: !!at,
      placeholderData: (x) => x,
    }),
    d = at ? q.data : undefined,
    ai = useMutation({ mutationFn: () => api<Row>('/ai/site-review', { ...key, proposal: p }) });
  useEffect(() => ai.reset(), [JSON.stringify(key)]);
  const brands = useMemo(
      () => [...new Set<string>(['Tanishq', ...(stores.data ?? []).map((x) => x.brand)])],
      [stores.data],
    ),
    n = (x: number) => x.toLocaleString('en-IN'),
    g = d?.demographics,
    shown = useMemo(
      () => (stores.data ?? []).filter((x) => cat === 'All' || categoryOf(x.brand) === cat),
      [stores.data, cat],
    ),
    count = (k: string) =>
      Object.entries(shown.reduce((o: Record<string, number>, x) => ((o[x[k]] = (o[x[k]] ?? 0) + 1), o), {}))
        .map(([k, v]) => ({ k, v }))
        .sort((a, b) => b.v - a.v),
    approx = shown.filter((x) => x.approx).length;
  return (
    <div className="page">
      <div className="head">
        <div>
          <h1>{pt ? 'Proposed site' : (s?.name ?? 'Store network')}</h1>
          <p className="sub">
            {at
              ? 'Titan stores, competitors and people around this point.'
              : 'Click a store to study its catchment, or click anywhere on the map to test a new site.'}
          </p>
        </div>
        {at && (
          <>
            <a
              className="btn"
              href={`https://www.google.com/maps/search/?api=1&query=${at.lat},${at.lng}`}
              target="_blank"
              rel="noreferrer"
            >
              Google Maps <ExternalLink size={15} aria-hidden />
            </a>
            <button
              className="btn"
              onClick={() => {
                setPt(null);
                setCode('');
              }}
            >
              All India
            </button>
          </>
        )}
        {pt && (
          <button className="btn pri" onClick={() => nav(`/new?type=Opening&lat=${pt.lat}&lng=${pt.lng}`)}>
            Request opening here
          </button>
        )}
      </div>
      {stores.data?.some((x) => !x.sample) && (
        <p className="dim">
          Store list compiled from public listings, not Titan’s own master.
          {approx > 0 && ` ${approx} of the ${shown.length} positions shown are approximate.`}
        </p>
      )}
      {d && (d.sample.stores || d.sample.market) && (
        <p className="note">This view includes sample data. Do not use it for a real decision.</p>
      )}
      <div className="head tools">
        <StorePicker
          stores={shown}
          value={pt ? '' : code}
          onChange={(c) => {
            setPt(null);
            setCode(c);
          }}
        />
        <div className="f">
          <span className="lab">Category</span>
          <Seg
            label="Category"
            value={cat}
            options={['All', 'Jewellery', 'Watches', 'Eyewear', 'Sarees'].map((c) => [c, c])}
            onChange={setCat}
          />
        </div>
        {pt && (
          <F label="Brand to test">
            <select value={brand} onChange={(e) => setB(e.target.value)}>
              {brands.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </F>
        )}
        {at && (
          <div className="f">
            <span className="lab">Radius</span>
            <Seg
              label="Radius"
              value={radius}
              options={[
                [1, '1 km'],
                [3, '3 km'],
                [5, '5 km'],
              ]}
              onChange={setR}
            />
          </div>
        )}
      </div>
      <Err e={q.error ?? stores.error} />
      <div className="cols">
        <div className="stack">
          <div>
            <SiteMap
              size="large"
              lat={at?.lat}
              lng={at?.lng}
              radius={at ? radius : undefined}
              stores={shown}
              competitors={d?.competitors}
              pois={d?.pois}
              onPick={(lat, lng) => setPt({ lat, lng })}
              onStore={(c) => {
                setPt(null);
                setCode(c);
              }}
            />
            <Legend site={!!at} />
          </div>
          {d && (
            <section className="card flush">
              <div className="bar">
                <h2>Titan stores within {radius} km</h2>
              </div>
              {d.stores.length ? (
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Store</th>
                        <th>Brand</th>
                        <th className="num">Distance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.stores.map((x: Row) => (
                        <tr key={x.store_code}>
                          <td>{x.name}</td>
                          <td>{x.brand}</td>
                          <td className="num">{x.km} km</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="empty">No other Titan stores in this radius.</p>
              )}
            </section>
          )}
          {d && (
            <section className="card flush">
              <div className="bar">
                <h2>Competitors within {radius} km</h2>
              </div>
              {d.competitors.length ? (
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Competitor</th>
                        <th>Category</th>
                        <th>Threat</th>
                        <th className="num">Distance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.competitors.map((x: Row) => (
                        <tr key={x.ROWID}>
                          <td>
                            {x.name}
                            <small>{x.note}</small>
                          </td>
                          <td>{x.category}</td>
                          <td>
                            <span className={`tag ${{ High: 'bad', Medium: 'warn' }[x.threat as string] ?? ''}`}>
                              {x.threat}
                            </span>
                          </td>
                          <td className="num">{x.km} km</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="empty">
                  {d.competitor_data ? 'None recorded in this radius.' : 'No competitor data is loaded for this area.'}
                </p>
              )}
            </section>
          )}
        </div>
        <aside className="stack">
          {!at && (
            <>
              <section className="card">
                <h2>Stores by brand</h2>
                <Bars data={count('brand')} />
              </section>
              <section className="card">
                <h2>Stores by region</h2>
                <Bars data={count('region')} />
              </section>
            </>
          )}
          {d && (
            <section className="card">
              <h2>Site score</h2>
              {d.score == null ? (
                <p className="dim">{d.factors[0].note}.</p>
              ) : (
                <>
                  <div className="score">
                    <b>{d.score}</b>
                    <span className="dim">out of 100 for {d.brand}</span>
                  </div>
                  <Bars
                    data={d.factors.map((f: Row) => ({
                      k: f.label,
                      v: (f.points / f.max) * 100,
                      label: `${f.points}/${f.max}`,
                    }))}
                  />
                  <ul className="plain dim" style={{ marginTop: 14 }}>
                    {d.factors.map((f: Row) => (
                      <li key={f.label}>{f.note}</li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}
          {g && (
            <section className="card">
              <h2>People within {radius} km</h2>
              <dl className="kv">
                <dt>Population</dt>
                <dd>{n(g.population)}</dd>
                <dt>Households</dt>
                <dd>{n(g.households)}</dd>
                <dt>Affluent households</dt>
                <dd>{g.affluent_pct}%</dd>
                <dt>Median age</dt>
                <dd>{g.median_age}</dd>
                <dt>Working professionals</dt>
                <dd>{g.working_pct}%</dd>
                <dt>Income index (city 100)</dt>
                <dd>{g.income_index}</dd>
              </dl>
            </section>
          )}
          {at && (
            <section className="card stack">
              <div>
                <h2>AI review</h2>
                <p className="dim">Explains the score and what an approver should ask. It does not set the score.</p>
              </div>
              {me.ai ? (
                <>
                  <div className="form">
                    <F label="Cost (₹ lakh)">
                      <input type="number" value={p.cost} onChange={(e) => setP({ ...p, cost: e.target.value })} />
                    </F>
                    <F label="Expected IRR (%)">
                      <input type="number" value={p.irr} onChange={(e) => setP({ ...p, irr: e.target.value })} />
                    </F>
                  </div>
                  <button className="btn" disabled={ai.isPending || !d} onClick={() => ai.mutate()}>
                    {ai.isPending ? 'Reviewing…' : 'Review this site'}
                  </button>
                </>
              ) : (
                <p className="dim">Not set up yet. Add the OpenAI key and model on the server.</p>
              )}
              <Err e={ai.error} />
              {ai.data && (
                <div className="stack" style={{ gap: 12 }} aria-live="polite">
                  <div>
                    <span className={`tag ${V[ai.data.verdict][0]}`}>{V[ai.data.verdict][1]}</span>
                  </div>
                  <p>{ai.data.summary}</p>
                  {(
                    [
                      ['Strengths', 'strengths'],
                      ['Risks', 'risks'],
                      ['Ask before approving', 'questions'],
                    ] as const
                  ).map(
                    ([t, k]) =>
                      ai.data![k].length > 0 && (
                        <div key={k}>
                          <h3>{t}</h3>
                          <ul className="plain">
                            {ai.data![k].map((x: string) => (
                              <li key={x}>{x}</li>
                            ))}
                          </ul>
                        </div>
                      ),
                  )}
                </div>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
