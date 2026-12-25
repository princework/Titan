import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
const here = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(here, '..', 'data');
// Local convenience only: load ../.env without a dependency. Real environment variables win.
const envFile = path.join(here, '..', '..', '.env');
if (fs.existsSync(envFile))
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z_]+)=([^#]*)/.exec(line);
    if (m && m[2].trim() && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim();
  }
export const config = {
  // AppSail's disk is not durable, so nothing is written there. With DATA_STORE=memory the data resets on restart.
  onCatalyst: !!process.env.X_ZOHO_CATALYST_LISTEN_PORT,
  dataStore: process.env.DATA_STORE === 'catalyst' ? 'catalyst' : 'memory',
  port: process.env.X_ZOHO_CATALYST_LISTEN_PORT || process.env.PORT || 9000,
  authMode: process.env.AUTH_MODE || (process.env.NODE_ENV === 'production' ? 'catalyst' : 'demo'),
  demoUser: process.env.DEMO_USER || 'titan',
  demoPassword: process.env.DEMO_PASSWORD || '',
  sessionSecret: process.env.SESSION_SECRET || '',
  openaiKey: process.env.OPENAI_API_KEY || '',
  openaiModel: process.env.OPENAI_MODEL || '',
  cronSecret: process.env.CRON_SECRET || '',
};
