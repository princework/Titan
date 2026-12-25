import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, date, due, Load, Sla, useName, type Row } from '../lib';
export default function Tasks() {
  const q = useQuery({ queryKey: ['tasks'], queryFn: () => api<Row[]>('/tasks') }),
    name = useName();
  return (
    <div className="page">
      <div>
        <h1>My tasks</h1>
        <p className="sub">
          Everything routed to you, soonest deadline first, including tasks you cover for someone else.
        </p>
      </div>
      <section className="card flush">
        <Load q={q}>
          {q.data?.length ? (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Task</th>
                    <th>Store</th>
                    <th>Request</th>
                    <th>Due</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {q.data.map((t) => (
                    <tr key={t.task_id}>
                      <td>
                        <b>{t.label}</b>
                        {t.delegated_from && <small>Covering for {name(t.delegated_from)}</small>}
                      </td>
                      <td>
                        {t.store_name}
                        <small>{t.type}</small>
                      </td>
                      <td>{t.request_no}</td>
                      <td>
                        {date(t.due_at)}
                        <small>{due(t.due_at)}</small>
                      </td>
                      <td>
                        <Sla s={t.sla} />
                      </td>
                      <td className="num">
                        <Link className="btn sm" to={`/requests/${t.request_no}`}>
                          Open
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">Nothing is waiting on you.</p>
          )}
        </Load>
      </section>
    </div>
  );
}
