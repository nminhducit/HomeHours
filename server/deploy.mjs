// Puts the server on your own free Cloudflare account and connects the bot. Run it again after every change:
//     node deploy.mjs

import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fetchRelease } from './src/update.js';

process.chdir(import.meta.dirname);
process.noDeprecation = true; // keep the output clean: hide Node's DEP0190 about spawning with the shell option
console.log(`HomeHours - set up the server (once, about 10 minutes)

You need three things, all free:

  1) A Cloudflare account. The browser opens in a moment so you
     can sign in. No account yet? Click "Sign Up" - no card needed.

  2) A Telegram bot. Open @BotFather, send /newbot, pick a name;
     it gives you a "token" to paste here later.

  3) Only if you change the source code: the free Build Tools for
     Visual Studio with ".NET desktop build tools". If you change
     nothing, skip it - HomeHours.exe is downloaded from GitHub.

Just follow the lines below. There is no other file to open and
no other command to run.`);
const step = (text) => console.log(`\n${text}`);
function wrangler(args, { input, show, allowFail } = {}) {
  const result = spawnSync('npx', ['--yes', 'wrangler@4', ...args], { shell: true, encoding: 'utf8', input, stdio: show ? 'inherit' : [input ? 'pipe' : 'inherit', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' } }); // the banner advertises another tool, which puzzles a parent
  const text = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  if (result.status !== 0 && !allowFail) { console.error(text); process.exit(1); }
  return result.status === 0 ? result.stdout ?? '' : (allowFail ? text : ''); // allowFail wants to read the error, e.g. the missing-subdomain notice
}

// From source when this PC can build it; otherwise the signed program of this exact version from the release, so no Build Tools are needed.
step('Building HomeHours.exe...');
const version = /Version = "([\d.]+)"/.exec(readFileSync('../agent/src/Program.cs', 'utf8'))[1];
const built = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '..\\agent\\build.ps1'], { stdio: 'inherit' }).status;
if (built === 2) { // no C# compiler on this PC: take the signed program from GitHub instead of building it
  step(`No C# compiler on this PC.
Downloading the signed HomeHours.exe ${version} from GitHub...`);
  try {
    const release = await fetchRelease(version); // same file the families update from; its signature is checked
    const bytes = release.part(release.files[release.manifest['/HomeHours.exe'].hash].at);
    writeFileSync('public/HomeHours.exe', Buffer.from(Buffer.from(bytes).toString('utf8'), 'base64'));
  } catch (error) {
    console.error(`\nThe C# compiler is missing and HomeHours.exe ${version}
could not be downloaded from GitHub: ${error.message}
Either install the free Build Tools for Visual Studio (choose
".NET desktop build tools"), or check your connection, then run
this again.
https://visualstudio.microsoft.com/downloads/#build-tools-for-visual-studio-2022`);
    process.exit(1);
  }
} else if (built !== 0) { // the compiler is there but the source did not compile
  console.error('\nThe source did not compile. See the error above.');
  process.exit(1);
}

step('Checking the Cloudflare account...');
if (/not authenticated/i.test(wrangler(['whoami']))) wrangler(['login'], { show: true });
const account = process.env.CLOUDFLARE_ACCOUNT_ID ?? JSON.parse(wrangler(['whoami', '--json'])).accounts[0].id; // with several, wrangler itself asks for this variable

const config = readFileSync('wrangler.toml', 'utf8');
if (config.includes('database_id = "local"')) {
  step('Creating the database...');
  // There is one already when this is a fresh copy of HomeHours, downloaded to update by hand. The family's data is in it.
  const existing = JSON.parse(wrangler(['d1', 'list', '--json'])).find(({ name }) => name === 'homehours');
  const id = existing?.uuid ?? /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/.exec(wrangler(['d1', 'create', 'homehours']))[0];
  writeFileSync('wrangler.toml', config.replace('database_id = "local"', `database_id = "${id}"`));
}
wrangler(['d1', 'execute', 'homehours', '--remote', '--yes', '--file', 'schema.sql']);

step('Uploading the server...');
const hash = createHash('sha256').update(readFileSync('public/HomeHours.exe')).digest('hex');
const deployArgs = ['deploy', '--var', `AGENT_VERSION:${version}`, '--var', `AGENT_HASH:${hash}`, '--var', `ACCOUNT:${account}`];
const findAddress = (text) => /https:\/\/[\w.-]+\.workers\.dev/.exec(text)?.[0];
let out = wrangler(deployArgs, { allowFail: true });
if (!findAddress(out) && /workers\.dev subdomain/i.test(out)) { // a brand-new account has no workers.dev subdomain; wrangler can register one right here
  step(`This Cloudflare account needs a workers.dev subdomain, chosen
once. Below, answer Yes and type a short name - it becomes part of
your server's web address.`);
  wrangler(deployArgs, { show: true }); // interactive: wrangler asks for the name, registers it, and deploys
  out = wrangler(deployArgs, { allowFail: true }); // deploy again, this time reading the address back
}
const address = findAddress(out);
if (!address) { console.error(out || 'Could not read the server address from wrangler.'); process.exit(1); }

const secrets = wrangler(['secret', 'list']);
if (!secrets.includes('BOT_TOKEN')) {
  step(`Paste the token from @BotFather, then press Enter.
It goes straight to Cloudflare and is not stored on this PC.`);
  wrangler(['secret', 'put', 'BOT_TOKEN'], { show: true });
}
if (!secrets.includes('UPDATE_TOKEN')) askForUpdateKey('');

step('Connecting the bot...');
let claim, answer;
do {
  // New ones every time: nothing has to be kept on this PC.
  claim = randomBytes(16).toString('hex');
  wrangler(['secret', 'bulk'], { input: JSON.stringify({ CLAIM: claim, HOOK_SECRET: randomBytes(24).toString('hex') }) });
  answer = null;
  for (let attempt = 0; attempt < 10 && (!answer?.bot || answer.updates === false); attempt++) { // new secrets need a few seconds to arrive everywhere
    await new Promise((resolve) => setTimeout(resolve, 3000));
    answer = await fetch(`${address}/connect`, { method: 'POST', headers: { 'x-claim': claim } }).then((response) => response.json()).catch(() => null);
  }
  if (!answer?.bot) {
    console.error(answer?.error // the token is kept at Cloudflare by now, so this script would not ask for it again
      ? 'Telegram did not accept this token. In the server folder run\n"npx wrangler@4 secret put BOT_TOKEN" to paste it again, then run\n"node deploy.mjs" again.'
      : 'The server has not answered yet. Run "node deploy.mjs" again\nin a minute.');
    process.exit(1);
  }
} while (answer.updates === false && askForUpdateKey('Cloudflare does not accept the update key it has, so a new one is needed.\n\n'));

const updates = answer.updates
  ? 'Automatic updates: on. The bot tells you about each one.'
  : 'Automatic updates: off. The bot tells you how to get each new\nversion. To turn them on, run this again.';
console.log(`\nDone. The server: ${address}\n${updates}\nThe first time, open this link on your phone to become the manager:\n\n    https://t.me/${answer.bot}?start=${claim}\n`);

// With this key the server can replace its own code when a release comes out, see src/update.js.
// "choice" is a part of Windows. Reading the keyboard in here instead would take keystrokes away from wrangler, which asks for the key itself.
function askForUpdateKey(problem) {
  step(`${problem}Automatic updates (recommended): the bot, the web page
and your child's PC move to new versions by themselves, without
running this again.
They need a Cloudflare key. It can only change Workers in your own
account, goes straight to Cloudflare and is not stored on this PC.
  1) Press C: the browser opens the page that creates the key,
     with everything filled in.
  2) At the bottom click "Review token", then "Create token",
     then copy the key.
  3) Come back here, paste it and press Enter.
Press K to skip. The bot then tells you how to update by hand.`);
  if (spawnSync('choice', ['/c', 'CK', '/n'], { stdio: 'inherit' }).status !== 1) return false;
  const page = `https://dash.cloudflare.com/?to=/:account/api-tokens&permissionGroupKeys=${encodeURIComponent('[{"key":"workers_scripts","type":"edit"}]')}&name=HomeHours`;
  spawnSync('rundll32', ['url.dll,FileProtocolHandler', page]);
  console.log(`Browser did not open? Open this page:\n${page}\n`);
  wrangler(['secret', 'put', 'UPDATE_TOKEN'], { show: true });
  return true;
}
