import { useQuery } from '@tanstack/react-query';
import { api, Bars, lakh, Load, type Row } from '../lib';
export default function Dashboard() {
  const q = useQuery({ queryKey: ['dash'], queryFn: () => api<Row>('/dashboard') }),
    d = q.data;
  return (
    <div className="page">
      <div>
        <h1>Dashboard</h1>
        <p className="sub">Live figures for the brands and regions you can see.</p>
      </div>
      <Load q={q}>
        {d && (
          <>
            <div className="stats">
              <div>
                <b>{d.open}</b>
                <span>Open requests</span>
              </div>
              <div className={d.delayed ? 'hot' : ''}>
                <b>{d.delayed}</b>
                <span>With an overdue step</span>
              </div>
              <div>
                <b>{d.completed}</b>
                <span>Completed</span>
              </div>
              <div>
                <b>{d.sla_pct == null ? 'None yet' : `${d.sla_pct}%`}</b>
                <span>Tasks closed on time</span>
              </div>
              <div>
                <b>{lakh(d.cost_open)}</b>
                <span>Estimated cost, open</span>
              </div>
            </div>
            <div className="two">
              <section className="card">
                <h2>Open requests by stage</h2>
                <Bars data={d.by_stage} />
              </section>
              <section className="card">
                <h2>Average days to close a step</h2>
                <Bars data={d.cycle} unit=" d" />
                <p className="dim" style={{ marginTop: 12 }}>
                  The dark tick is the allowed time. Averages use calendar days.
                </p>
              </section>
              <section className="card">
                <h2>Requests by brand</h2>
                <Bars data={d.by_brand} />
              </section>
              <section className="card">
                <h2>Requests by type</h2>
                <Bars data={d.by_type} />
              </section>
            </div>
          </>
        )}
      </Load>
    </div>
  );
}
