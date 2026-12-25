// Assembles build/appsail: server, built web app and production dependencies, ready for `catalyst deploy appsail`.
// .env is always left out, and server/data unless --with-stores is given.
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const out = path.join(root, 'build', 'appsail');
if (!fs.existsSync(path.join(root, 'client', 'dist', 'index.html'))) {
  console.error('client/dist is missing. Run: npm run build:appsail');
  process.exit(1);
}
// app-config.json is made by the Catalyst CLI and holds the environment variables, so it survives a rebuild.
const configFile = path.join(out, 'app-config.json');
const appConfig = fs.existsSync(configFile) ? fs.readFileSync(configFile) : null;
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'server'), { recursive: true });
fs.cpSync(path.join(root, 'server', 'src'), path.join(out, 'server', 'src'), { recursive: true });
fs.cpSync(path.join(root, 'client', 'dist'), path.join(out, 'client', 'dist'), { recursive: true });
if (appConfig) fs.writeFileSync(configFile, appConfig);

// Imported stores go in only when asked: npm run build:appsail -- --with-stores
const stores = path.join(root, 'server', 'data', 'stores.json');
if (process.argv.includes('--with-stores')) {
  fs.mkdirSync(path.join(out, 'server', 'data'));
  fs.copyFileSync(stores, path.join(out, 'server', 'data', 'stores.json'));
  console.log('Included the imported store list');
}

// Pin the exact versions that were tested, taken from the root lockfile.
const server = require('../server/package.json');
const lock = require('../package-lock.json').packages;
const dependencies = Object.fromEntries(
  Object.keys(server.dependencies).map((n) => [
    n,
    (lock[`server/node_modules/${n}`] ?? lock[`node_modules/${n}`]).version,
  ]),
);
const pkg = { name: 'titan-slm', private: true, version: server.version, type: 'module', dependencies };
fs.writeFileSync(path.join(out, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
execSync('npm install --omit=dev --no-audit --no-fund', { cwd: out, stdio: 'inherit' });
console.log(`Ready to deploy: ${out}`);
