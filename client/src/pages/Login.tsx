import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Logo } from '../Logo';
import { api, Err } from '../lib';
import dots from '../dots.json';
const CAT = ['jewellery', 'watches', 'eyewear', 'sarees'];
/** Real store positions, rounded to about 10 km. Together they draw the country. */
function Network() {
  const k = Math.cos((22 * Math.PI) / 180);
  return (
    <svg className="network" viewBox="0 0 270 290" aria-hidden="true">
      {(dots as number[][]).map(([lng, lat, c], i) => (
        <circle
          key={i}
          cx={(lng - 68) * 9.6 * k + 4}
          cy={(35.6 - lat) * 9.9 + 4}
          r={c === 0 ? 1.9 : 1.45}
          className={CAT[c]}
          style={{ animationDelay: `${Math.round((35.6 - lat) * 28)}ms` }}
        />
      ))}
    </svg>
  );
}
export default function Login({ done }: { done: () => void }) {
  const [u, setU] = useState(''),
    [p, setP] = useState(''),
    [show, setShow] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setE] = useState<unknown>(null);
  return (
    <div className="login">
      <div className="l">
        <Logo />
        <Network />
        <div className="say">
          <h1>Every store, from opening to closure</h1>
          <p>Raise a request, see who approves it, and follow it to handover.</p>
        </div>
      </div>
      <div className="r">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setE(null);
            try {
              await api('/login', { username: u, password: p });
              done();
            } catch (x) {
              setE(x);
              setBusy(false);
            }
          }}
        >
          <div>
            <h2>Sign in</h2>
            <p className="sub">Use the demo account you were given.</p>
          </div>
          <div className="f">
            <label htmlFor="user">Username</label>
            <input
              id="user"
              autoFocus
              required
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={u}
              onChange={(e) => setU(e.target.value)}
            />
          </div>
          <div className="f">
            <label htmlFor="pass">Password</label>
            <div className="pass">
              <input
                id="pass"
                required
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                value={p}
                onChange={(e) => setP(e.target.value)}
              />
              <button
                type="button"
                aria-label={show ? 'Hide password' : 'Show password'}
                onClick={() => setShow(!show)}
              >
                {show ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
              </button>
            </div>
          </div>
          <Err e={error} />
          <button className="btn pri big" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
