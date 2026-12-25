import path from 'node:path';
import fs from 'node:fs';
import { config, DATA_DIR } from './config.js';
import { MemoryDb } from './db.js';
import { seed } from './seed/seed.js';
import { createApp } from './app.js';

const file = path.join(DATA_DIR, 'stores.json');
const storeRows = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
const started = (app) =>
  app.listen(config.port, () =>
    console.log(`API ready on http://localhost:${config.port} (auth: ${config.authMode}, data: ${config.dataStore})`),
  );

if (config.dataStore === 'catalyst') {
  const { default: catalyst } = await import('zcatalyst-sdk-node');
  const { CatalystDb, catalystSession } = await import('./catalyst-db.js');
  const db = new CatalystDb();
  const makeSeed = async () => {
    const m = new MemoryDb();
    await seed(m, { storeRows });
    return m;
  };
  // No timer here: without a request there are no credentials. Catalyst Cron calls /internal/sla-tick.
  started(
    createApp(db, { session: catalystSession(db, (req) => catalyst.initialize(req, { scope: 'admin' }), makeSeed) }),
  );
} else {
  const db = new MemoryDb(config.onCatalyst ? null : path.join(DATA_DIR, 'dev-db.json'));
  if (!(await db.find('AppUser')).length) await seed(db, { storeRows });
  const app = createApp(db);
  started(app);
  await app.locals.engine.slaTick();
  setInterval(() => app.locals.engine.slaTick().catch(console.error), 15 * 60e3).unref();
}
