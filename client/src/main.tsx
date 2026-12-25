import { Component, StrictMode, lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calculator,
  ChartColumn,
  ClipboardCheck,
  House,
  LogOut,
  MapPin,
  Plus,
  Rows3,
  SlidersHorizontal,
} from 'lucide-react';
import '@fontsource-variable/instrument-sans';
import './tokens.css';
import './app.css';
import { api, Err, MeCtx, session, type Me, type Row } from './lib';
import { Logo } from './Logo';
import Login from './pages/Login';
import Home from './pages/Home';
import Tasks from './pages/Tasks';
import Requests from './pages/Requests';
import Detail from './pages/Detail';
import Roi from './pages/Roi';
import Dashboard from './pages/Dashboard';
import Masters from './pages/Masters';
const NewRequest = lazy(() => import('./pages/NewRequest')),
  Location = lazy(() => import('./pages/Location'));
/** A page that fails to load, for example after a new release, offers a reload instead of a blank screen. */
class Safe extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  render() {
    return this.state.bad ? (
      <div className="empty">
        <p>This page did not load.</p>
        <button className="btn" style={{ marginTop: 12 }} onClick={() => location.reload()}>
          Reload
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
function Shell({ me, out }: { me: Me; out: () => void }) {
  const t = useQuery({ queryKey: ['tasks'], queryFn: () => api<Row[]>('/tasks') }),
    nav = useNavigate();
  const L = (to: string, Icon: any, label: string, n?: number) => (
    <NavLink to={to} end={to === '/'} title={label}>
      <Icon size={18} aria-hidden />
      <span>{label}</span>
      {!!n && (
        <i className="n" style={{ fontStyle: 'normal' }}>
          {n}
        </i>
      )}
    </NavLink>
  );
  return (
    <MeCtx.Provider value={me}>
      <div className="shell">
        <nav className="side" aria-label="Main">
          <Logo />
          {L('/', House, 'Home')}
          {L('/tasks', ClipboardCheck, 'My tasks', t.data?.length)}
          {L('/new', Plus, 'New request')}
          {L('/requests', Rows3, 'Requests')}
          {L('/location', MapPin, 'Location')}
          {L('/roi', Calculator, 'ROI calculator')}
          {L('/dashboard', ChartColumn, 'Dashboard')}
          {me.admin && L('/masters', SlidersHorizontal, 'Masters & routing')}
          <div className="me">
            {me.demo && (
              <label>
                <span>Viewing as</span>
                <select value={me.user_id} onChange={(e) => me.as(e.target.value)}>
                  {Object.entries(me.people).map(([id, p]) => (
                    <option key={id} value={id}>
                      {p.name}, {p.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              onClick={() => {
                nav('/');
                out();
              }}
            >
              <LogOut size={16} aria-hidden />
              <span>Sign out</span>
            </button>
          </div>
        </nav>
        <main>
          <Safe>
            <Suspense fallback={<div className="empty">Loading…</div>}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/tasks" element={<Tasks />} />
                <Route path="/new" element={<NewRequest />} />
                <Route path="/requests" element={<Requests />} />
                <Route path="/requests/:no" element={<Detail />} />
                <Route path="/location" element={<Location />} />
                <Route path="/roi" element={<Roi />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/masters" element={<Masters />} />
                <Route path="*" element={<Navigate to="/" />} />
              </Routes>
            </Suspense>
          </Safe>
        </main>
      </div>
    </MeCtx.Provider>
  );
}
function App() {
  const [u, setU] = useState(session.get()),
    qc = useQueryClient(),
    load = (id: string) => ({ queryKey: ['me', id], queryFn: () => api<Me>('/me'), retry: false }),
    q = useQuery(load(u));
  const me = useMemo(
    () =>
      q.data && {
        ...q.data,
        // Load the new person first, so the screen changes once and never shows the last person's data.
        as: async (id: string) => {
          session.set(id);
          await qc.fetchQuery(load(id));
          qc.removeQueries({ predicate: (x) => x.queryKey[0] !== 'me' });
          setU(id);
        },
      },
    [q.data],
  );
  const restart = () => {
    session.set('');
    qc.clear();
    setU(session.get());
  };
  if (q.error)
    return (q.error as any).status === 401 ? (
      <Login
        done={() => {
          restart();
          q.refetch();
        }}
      />
    ) : (
      <div className="empty">
        <Err e={q.error} />
        <button className="btn" style={{ marginTop: 12 }} onClick={() => q.refetch()}>
          Try again
        </button>
      </div>
    );
  if (!me) return <div className="empty">Loading…</div>;
  return (
    <Shell
      key={u}
      me={me}
      out={async () => {
        await api('/logout', {}).catch(() => {});
        restart();
        q.refetch();
      }}
    />
  );
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { staleTime: 10_000, retry: 1 } } })}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
