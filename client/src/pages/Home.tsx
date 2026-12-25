import { lazy, Suspense } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, ArrowRight, DoorClosed, Hammer, MapPinned, Store } from 'lucide-react';
import { api, due, lakh, Load, Sla, useMe, useName, type Row } from '../lib';
const SiteMap = lazy(() => import('../Map'));
const T: [string, any, string][] = [
  ['Opening', Store, 'New site to go-live'],
  ['Renovation', Hammer, 'Refit an existing store'],
  ['Conversion', ArrowLeftRight, 'Change format or ownership'],
  ['Relocation', MapPinned, 'Move to a new site'],
  ['Closure', DoorClosed, 'Close and clear assets'],
];
export default function Home() {
  const me = useMe(),
    nav = useNavigate(),
    name = useName(),
    t = useQuery({ queryKey: ['tasks'], queryFn: () => api<Row[]>('/tasks') }),
    r = useQuery({ queryKey: ['requests'], queryFn: () => api<Row[]>('/requests') }),
    s = useQuery({ queryKey: ['stores'], queryFn: () => api<Row[]>('/stores') });
  const live = r.data?.filter((x) => ['In progress', 'Returned'].includes(x.status)) ?? [],
    late = live.filter((x) => x.sla === 'overdue').length;
  return (
    <div className="page">
      <div>
        <h1>Hello, {me.name.split(' ')[0]}</h1>
        <p className="sub">
          {s.data ? `${s.data.length.toLocaleString('en-IN')} stores in your view. ` : ''}
          {r.data
            ? `${live.length} project${live.length === 1 ? '' : 's'} under way, ${late || 'none'} running late.`
            : ''}
        </p>
      </div>
      <section aria-label="Start a request">
        <h2 className="lead">What is happening to the store?</h2>
        <div className="types">
          {T.map(([k, I, x]) => (
            <Link key={k} to={`/new?type=${k}`}>
              <I size={22} aria-hidden />
              <b>{k}</b>
              <span>{x}</span>
              <ArrowRight className="go" size={17} aria-hidden />
            </Link>
          ))}
        </div>
      </section>
      <div className="cols">
        <section className="card flush">
          <div className="bar">
            <h2>Stores and live projects</h2>
            <Link to="/location">Explore the map</Link>
          </div>
          <Suspense fallback={<div className="map" />}>
            <SiteMap
              stores={s.data}
              projects={live}
              onProject={(no) => nav(`/requests/${no}`)}
              onStore={(c) => nav(`/location?store=${encodeURIComponent(c)}`)}
            />
          </Suspense>
        </section>
        <div className="stack">
          <section className="card flush">
            <div className="bar">
              <h2>Waiting on you</h2>
              {!!t.data?.length && <Link to="/tasks">All {t.data.length}</Link>}
            </div>
            <Load q={t}>
              {t.data?.length ? (
                <ul className="rows">
                  {t.data.slice(0, 4).map((x) => (
                    <li key={x.task_id}>
                      <Link to={`/requests/${x.request_no}`}>
                        <b>{x.label}</b>
                        <small>
                          {x.store_name}. {due(x.due_at)}
                        </small>
                      </Link>
                      <Sla s={x.sla} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty">Nothing is waiting on you.</p>
              )}
            </Load>
          </section>
          <section className="card flush">
            <div className="bar">
              <h2>Live projects</h2>
              <Link to="/requests">All requests</Link>
            </div>
            <Load q={r}>
              {live.length ? (
                <ul className="rows">
                  {live.slice(0, 5).map((x) => (
                    <li key={x.request_no}>
                      <Link to={`/requests/${x.request_no}`}>
                        <b>{x.store_name}</b>
                        <small>
                          {x.type}
                          {x.cost ? `, ${lakh(x.cost)}` : ''}. With{' '}
                          {[...new Set<string>(x.waiting_on)].map(name).join(', ')}
                        </small>
                      </Link>
                      <Sla s={x.sla} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty">No open projects.</p>
              )}
            </Load>
          </section>
        </div>
      </div>
    </div>
  );
}
