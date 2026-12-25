// One shared sign-in for the POC. It proves the visitor may see the demo; the persona picker decides whose view they get.
// Replace with Catalyst Authentication before real users or confidential data.
import crypto from 'node:crypto';
import { config } from './config.js';

const COOKIE = 'slm_session';
const HOURS = 12;
const secret = config.sessionSecret || crypto.randomBytes(32).toString('hex'); // random: a restart signs everyone out
const sign = (v) => crypto.createHmac('sha256', secret).update(v).digest('hex');
const same = (a, b) => crypto.timingSafeEqual(Buffer.from(sign(String(a))), Buffer.from(sign(String(b))));
const cookie = (value, age) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${config.onCatalyst ? '; Secure' : ''}`;

export async function login(req, res) {
  if (!config.demoPassword)
    return res.status(503).json({ error: 'Sign-in is not set up. Add DEMO_PASSWORD on the server.' });
  const { username, password } = req.body ?? {};
  const ok =
    same(
      String(username ?? '')
        .trim()
        .toLowerCase(),
      config.demoUser.toLowerCase(),
    ) & same(password ?? '', config.demoPassword);
  if (!ok) {
    await new Promise((r) => setTimeout(r, 500)); // slows guessing
    return res.status(401).json({ error: 'That username or password is not right. Check both and try again.' });
  }
  const exp = String(Date.now() + HOURS * 36e5);
  res.setHeader('set-cookie', cookie(`${exp}.${sign(exp)}`, HOURS * 3600));
  res.json({ ok: true });
}
export function logout(_req, res) {
  res.setHeader('set-cookie', cookie('', 0));
  res.json({ ok: true });
}
export function requireLogin(req, res, next) {
  const [exp, mac] = (new RegExp(`(?:^|; )${COOKIE}=([\\w.]+)`).exec(req.get('cookie') ?? '')?.[1] ?? '').split('.');
  if (exp && mac && same(mac, sign(exp)) && Number(exp) > Date.now()) return next();
  res.status(401).json({ error: 'Please sign in' });
}
