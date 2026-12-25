import { createContext, useContext, useState, type ReactNode } from 'react';
export type Me = {
  user_id: string;
  name: string;
  title: string;
  admin: boolean;
  roles: string[];
  can_raise: boolean;
  ai: boolean;
  demo: boolean;
  as: (user: string) => Promise<void>;
  people: Record<string, { name: string; title: string }>;
};
export type Row = Record<string, any>;
const KEY = 'slm-user';
/** Whose view opens after sign-in: the workflow admin, who sees every store and request. */
const HOME_USER = 'admin';
export const session = {
  get: () => {
    try {
      return sessionStorage.getItem(KEY) ?? HOME_USER;
    } catch {
      return HOME_USER;
    }
  },
  set: (v: string) => {
    try {
      v ? sessionStorage.setItem(KEY, v) : sessionStorage.removeItem(KEY);
    } catch {
      /* private mode */
    }
  },
};
export async function api<T = any>(path: string, body?: unknown, method = body ? 'POST' : 'GET'): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-demo-user': session.get() },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.');
  }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(j?.error ?? 'The server did not respond. Try again.'), { status: r.status });
  return j;
}
export const MeCtx = createContext<Me>(null as any);
export const useMe = () => useContext(MeCtx);
export const useName = () => {
  const me = useMe();
  return (id: string) => (id === 'system' ? 'System' : (me.people[id]?.name ?? id));
};
export const ROLE: Record<string, string> = {
  RBM: 'Regional Business Manager',
  RBH: 'Regional Business Head',
  NSM: 'National Sales Manager',
  BUSINESS_HEAD: 'Business Head',
  DIV_COMM: 'Commercial review',
  CFO: 'CFO',
  CEO: 'CEO',
  MD: 'Managing Director',
  REG_PROJECTS: 'Regional Projects',
  PROJECTS_HEAD: 'Projects Head',
  REG_IT: 'Regional IT',
  REG_IT_HEAD: 'Regional IT Head',
  REG_LEGAL: 'Regional Legal',
  REG_FINANCE: 'Regional Finance',
  REG_BD: 'Business Development',
  FRANCHISE_TEAM: 'Franchise team',
  DESIGNER: 'Designer',
  RETAIL_PROC: 'Retail Procurement',
  REQUESTER: 'Requester',
};
export const date = (s?: string) =>
  s ? new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
export const when = (s: string) =>
  new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const lakh = (n?: number | null) =>
  n == null ? '' : `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 1 })} L`;
export function due(s: string) {
  const d = (new Date(s).getTime() - Date.now()) / 36e5,
    a = Math.abs(d),
    t = a < 24 ? `${Math.max(1, Math.round(a))} h` : `${Math.round(a / 24)} d`;
  return d < 0 ? `${t} overdue` : `Due in ${t}`;
}
export const Sla = ({ s }: { s: string }) =>
  s === 'overdue' ? (
    <span className="tag bad">Overdue</span>
  ) : s === 'risk' ? (
    <span className="tag warn">Due soon</span>
  ) : (
    <span className="tag ok">On track</span>
  );
export const Status = ({ s }: { s: string }) => (
  <span className={`tag ${{ Completed: 'ok', Rejected: 'bad', Returned: 'warn' }[s] ?? 'info'}`}>{s}</span>
);
export const Err = ({ e }: { e: unknown }) =>
  e ? (
    <div className="err" role="alert">
      {(e as Error).message}
    </div>
  ) : null;
export const Load = ({ q, children }: { q: { isLoading: boolean; error: unknown }; children: ReactNode }) =>
  q.isLoading ? (
    <div className="empty" aria-busy="true">
      Loading…
    </div>
  ) : q.error ? (
    <Err e={q.error} />
  ) : (
    <>{children}</>
  );
export function F({
  label,
  hint,
  full,
  children,
}: {
  label: string;
  hint?: string;
  full?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`f ${full ? 'full' : ''}`}>
      <label>
        <span className="lab">{label}</span>
        {children}
      </label>
      {hint && <small>{hint}</small>}
    </div>
  );
}
export function Seg({
  value,
  options,
  onChange,
  label,
}: {
  value: any;
  options: [any, string][];
  onChange: (v: any) => void;
  label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, t]) => (
        <button type="button" key={String(v)} aria-pressed={v === value} onClick={() => onChange(v)}>
          {t}
        </button>
      ))}
    </div>
  );
}
export function Bars({
  data,
  unit = '',
}: {
  data: { k: string; v: number; target?: number; label?: string }[];
  unit?: string;
}) {
  const max = Math.max(1, ...data.map((d) => Math.max(d.v, d.target ?? 0)));
  return data.length ? (
    <div className="hb">
      {data.map((d) => [
        <span key={d.k}>{d.k}</span>,
        <span className="t" key={d.k + 't'}>
          <i style={{ width: `${(d.v / max) * 100}%` }} />
          {d.target != null && <em style={{ left: `${Math.min(99.5, (d.target / max) * 100)}%` }} />}
        </span>,
        <b key={d.k + 'v'}>
          {d.label ?? d.v}
          {unit}
        </b>,
      ])}
    </div>
  ) : (
    <p className="dim">Nothing to show yet.</p>
  );
}
export function useForm<T extends Row>(init: T) {
  const [v, set] = useState<T>(init);
  return { v, set: (p: Partial<T>) => set((o) => ({ ...o, ...p })) };
}
