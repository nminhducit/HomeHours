// Keeps a family on the newest version: the bot, the web page, and the program that the children's PCs fetch from here.
//
// A release is one file on GitHub, made by release.mjs: the same for everyone, and signed with a key that only the maker of
// HomeHours has. This server fetches it and replaces itself. So nobody needs a way in, and GitHub learns nothing about the family.

import { t } from './i18n.js';
import { claimOnce, getValue, setValue } from './store.js';
import { registerBot, tellParents } from './telegram.js';

const REPOSITORY = 'https://github.com/nminhducit/HomeHours';
export const FILE = 'homehours.update'; // 64 bytes of signature, a line of JSON, then the files: see pack.mjs
export const MAKER = 'Lt5136mvANrYi18o19GnUqKt-AoXsyzSg0d8Ya-WkWI'; // the public half of the maker's key, filled in by release.mjs

// 1.10.0 is newer than 1.9.0. Not with localeCompare: the first use of it takes longer than all the rest of an update.
const rank = (version) => version.split('.').reduce((sum, part) => sum * 1000 + Number(part), 0);
export const isNewer = (version, than) => rank(version) > rank(than);

// Runs every five minutes, and returns true when it put up a new version. AGENT_VERSION is the version of everything here;
// it is uploaded together with the code.
export async function keepUpdated(env, now) {
  const running = env.AGENT_VERSION;
  if (!running) return; // wrangler dev
  const m = t(await getValue(env.DB, 'lang'));

  const known = await getValue(env.DB, 'version');
  if (!known || isNewer(running, known)) {
    await setValue(env.DB, 'version', running);
    if (known) { // the first run of a new version
      await registerBot(env, await getValue(env.DB, 'origin'));
      await tellParents(env, m.updated(running, `${REPOSITORY}/releases/tag/v${running}`));
    }
  }

  if (!await claimOnce(env.DB, `update:${Math.floor(now / 900)}`, now)) return;   // check GitHub for a new release every 15 minutes
  const newest = await newestVersion();
  if (!newest || !isNewer(newest, running)) return;

  // The parents hear of it when it went wrong twice. They are told before the third try and not after it,
  // because a try that runs into one of Cloudflare's limits is cut off without a word.
  const [version, tries] = (await getValue(env.DB, 'update') ?? '').split(' ');
  const attempt = version === newest ? Number(tries) + 1 : 1;
  await setValue(env.DB, 'update', `${newest} ${attempt}`);
  if (attempt === (env.UPDATE_TOKEN ? 3 : 1))
    await tellParents(env, m.newVersion(newest, running, `${REPOSITORY}/archive/refs/tags/v${newest}.zip`, `${REPOSITORY}/releases/tag/v${newest}`));
  if (!env.UPDATE_TOKEN) return;
  await install(env, await fetchRelease(newest, env.MAKER));
  return true;
}

// GitHub leads from here to the page of the newest release, whose address ends in the version. It also leads on when the repository
// was renamed. Unlike GitHub's API this has no limit per address, and Workers share theirs.
export async function newestVersion() {
  const page = await fetch(`${REPOSITORY}/releases/latest`, { method: 'HEAD' });
  return /\/v(\d+\.\d+\.\d+)$/.exec(page.url)?.[1];
}

export async function fetchRelease(version, maker) {
  const response = await fetch(`${REPOSITORY}/releases/download/v${version}/${FILE}`);
  if (!response.ok) throw new Error(`Release ${version} is not there: ${response.status}`);
  return openRelease(new Uint8Array(await response.arrayBuffer()), version, maker);
}

export async function openRelease(file, version, maker = MAKER) {
  const key = await crypto.subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', x: maker }, 'Ed25519', false, ['verify']);
  const digest = await crypto.subtle.digest('SHA-256', file.subarray(64));
  if (!await crypto.subtle.verify('Ed25519', key, file.subarray(0, 64), digest)) throw new Error(`Release ${version} is not signed by the maker of HomeHours`);
  const line = file.indexOf(10, 64); // the end of the JSON; the signature may contain this byte too
  const release = JSON.parse(new TextDecoder().decode(file.subarray(64, line)));
  if (release.version !== version) throw new Error(`Release ${version} contains ${release.version}`); // an old one, with its old faults, under a new name
  return { ...release, part: ([from, to]) => file.subarray(line + 1 + from, line + 1 + to) };
}

const script = (env) => `accounts/${env.ACCOUNT}/workers/scripts/homehours`;

// The steps of "wrangler deploy": https://developers.cloudflare.com/workers/static-assets/direct-upload/
async function install(env, release) {
  await env.DB.batch(release.schema.map((sql) => env.DB.prepare(sql)));

  const session = await cloudflare('POST', `${script(env)}/assets-upload-session`, env.UPDATE_TOKEN, { manifest: release.manifest });
  let receipt = session.jwt; // already one when Cloudflare has every file
  for (const bucket of session.buckets) {
    const form = new FormData();
    for (const hash of bucket) form.append(hash, new File([release.part(release.files[hash].at)], hash, { type: release.files[hash].type }));
    receipt = (await cloudflare('POST', `accounts/${env.ACCOUNT}/workers/assets/upload?base64=true`, session.jwt, form)).jwt ?? receipt;
  }

  const form = new FormData();
  form.append('metadata', JSON.stringify({ ...release.metadata, assets: { ...release.metadata.assets, jwt: receipt } }));
  for (const [name, at] of Object.entries(release.modules)) form.append(name, new File([release.part(at)], name, { type: 'application/javascript+module' }));
  await cloudflare('PUT', `${script(env)}/schedules`, env.UPDATE_TOKEN, release.schedules);
  await cloudflare('PUT', `${script(env)}?bindings_inherit=strict`, env.UPDATE_TOKEN, form); // strict: rather no update than one without its database
}

// For deploy.mjs: null without a key, otherwise whether Cloudflare accepts it for this server.
export const keyWorks = (env) => env.UPDATE_TOKEN ? cloudflare('GET', `${script(env)}/schedules`, env.UPDATE_TOKEN).then(() => true, () => false) : null;

async function cloudflare(method, path, token, body) {
  const isForm = body instanceof FormData; // fetch then writes the content type itself
  const response = await fetch(`https://api.cloudflare.com/client/v4/${path}`, {
    method, headers: { authorization: `Bearer ${token}`, ...(!isForm && { 'content-type': 'application/json' }) }, body: isForm ? body : JSON.stringify(body),
  });
  const answer = await response.json().catch(() => null);
  if (!answer?.success) throw new Error(`Cloudflare ${method} ${path}: ${answer?.errors?.[0]?.message ?? response.status}`);
  return answer.result;
}
