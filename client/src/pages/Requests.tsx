import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, Load, Sla, Status, useName, type Row } from '../lib';
export default function Requests() {
  const q = useQuery({ queryKey: ['requests'], queryFn: () => api<Row[]>('/requests') }),
    name = useName(),
    [s, setS] = useState(''),
    rows = q.data?.filter((r) =>
      `${r.request_no} ${r.store_name} ${r.brand} ${r.type} ${r.region} ${r.status}`
        .toLowerCase()
        .includes(s.toLowerCase()),
    );
  return (
    <div className="page">
      <div className="head">
        <div>
          <h1>Requests</h1>
          <p className="sub">Store projects in your brands and regions.</p>
        </div>
        <input
          className="inp"
          style={{ width: 280 }}
          placeholder="Search store, brand, type"
          aria-label="Search requests"
          value={s}
          onChange={(e) => setS(e.target.value)}
        />
      </div>
      <section className="card flush">
        <Load q={q}>
          {rows?.length ? (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th className="wide">Request</th>
                    <th>Store</th>
                    <th className="wide">Type</th>
                    <th className="wide">Stage</th>
                    <th className="wide">Waiting on</th>
                    <th>Status</th>
                    <th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.request_no}>
                      <td className="id wide">
                        <Link to={`/requests/${r.request_no}`}>{r.request_no}</Link>
                        {r.parent_no && <small>Part of {r.parent_no}</small>}
                      </td>
                      <td>
                        <Link to={`/requests/${r.request_no}`}>{r.store_name}</Link>
                        <small>
                          {r.type}, {r.region}
                        </small>
                      </td>
                      <td className="wide">{r.type}</td>
                      <td className="wide">{r.stage}</td>
                      <td className="wide">{[...new Set<string>(r.waiting_on)].map(name).join(', ')}</td>
                      <td>
                        <Status s={r.status} />
                      </td>
                      <td>{['In progress', 'Returned'].includes(r.status) && <Sla s={r.sla} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">No requests match.</p>
          )}
        </Load>
      </section>
    </div>
  );
}
