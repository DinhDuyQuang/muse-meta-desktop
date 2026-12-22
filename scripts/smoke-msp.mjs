// MSP smoke check without any model usage (`npm run smoke`):
//  - locates the local Muse CLI the same way the app does (src/main/cli-locator.ts)
//  - `muse serve --provider echo --no-session-log` with a throwaway XDG_DATA_HOME
//  - handshake (initialize + initialized), then one read-only `session/list`.
// The Docker runtime is not covered. Exits non-zero on failure.
import { build } from 'esbuild';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

async function load(entry) {
  const r = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent' });
  return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
}

const { locateCli, readReleaseInfo } = await load('src/main/cli-locator.ts');
const { MspClient } = await load('src/main/msp-client.ts');
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;

const cli = await locateCli(process.env.MUSE_CLI_PATH);
if (!cli.found) {
  console.log('FAIL Muse CLI not found (PATH or %LOCALAPPDATA%\\Programs\\muse). Set MUSE_CLI_PATH to override.');
  process.exit(1);
}

const dataHome = mkdtempSync(join(tmpdir(), 'muse-desktop-smoke-'));
const env = { ...process.env, XDG_DATA_HOME: dataHome };
for (const k of Object.keys(env)) if (k.startsWith('ELECTRON_')) delete env[k];
const args = ['serve', '--provider', 'echo', '--no-session-log'];
let spec;
if (cli.binaryPath) {
  const rel = readReleaseInfo(cli);
  if (rel) env.MUSE_RELEASE_INFO = rel;
  else delete env.MUSE_RELEASE_INFO;
  spec = { command: cli.binaryPath, args, cwd: homedir(), env };
} else {
  // Same fixed command line as the app's launcher mode (no user text).
  spec = { command: process.env.ComSpec || 'cmd.exe', args: [`/d /s /c ""${cli.launcherPath}" ${args.join(' ')}"`], cwd: homedir(), env, verbatim: true };
}

const client = new MspClient();
let failed = false;
try {
  client.start(spec);
  const init = await client.request(
    'initialize',
    { clientInfo: { name: 'muse_desktop_smoke', title: 'Muse Desktop smoke', version }, capabilities: { experimentalApi: true } },
    5 * 60_000,
  );
  client.notify('initialized');
  console.log(`ok   initialize: ${init.serverInfo?.name} ${init.serverInfo?.version} (${cli.source}: ${cli.binaryPath || cli.launcherPath})`);
  const list = await client.request('session/list', { limit: 5 }, 30_000);
  if (!Array.isArray(list.sessions)) throw new Error(`session/list: no sessions array (${JSON.stringify(list).slice(0, 300)})`);
  console.log(`ok   session/list: ${list.sessions.length} session(s), nextCursor ${JSON.stringify(list.nextCursor ?? null)}`);
} catch (e) {
  failed = true;
  console.log(`FAIL ${e instanceof Error ? e.message : String(e)}`);
  for (const line of client.stderr.slice(-20)) console.log(`     stderr: ${line}`);
} finally {
  await client.stop(3000);
  rmSync(dataHome, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
console.log(failed ? '\nsmoke failed' : '\nsmoke passed');
process.exit(failed ? 1 : 0);
