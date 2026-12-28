import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { pack } from '../pack.mjs';
import { FILE, isNewer } from '../src/update.js';
import { startFamily } from './support.js';

const RELEASES = 'https://github.com/nminhducit/HomeHours/releases';
const program = Buffer.from('MZ the new program');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
let maker, release;
do { // one signature in five contains the byte that also ends the JSON, so make sure to meet it
  maker = generateKeyPairSync('ed25519');
  release = pack('1.2.0', program, maker.privateKey);
} while (!release.subarray(0, 64).includes(10));

// A family on 1.1.0, and an internet with GitHub and Cloudflare in it. Cloudflare answers the way its documentation says.
async function startOld(newest, file, key = 'update-key') {
  const family = await startFamily('2026-12-28T18:00');
  Object.assign(family.env, { AGENT_VERSION: '1.1.0', AGENT_HASH: 'old', ACCOUNT: 'acc', UPDATE_TOKEN: key, MAKER: maker.publicKey.export({ format: 'jwk' }).x });
  family.cloudflare = [];
  family.told = (what) => family.telegram.filter((call) => call.method === 'sendMessage' && what.test(call.text));
  const telegram = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (url.startsWith('https://api.telegram.org/')) return telegram(url, init);
    if (url === `${RELEASES}/latest`) return Object.defineProperty(new Response(), 'url', { value: newest ? `${RELEASES}/tag/v${newest}` : RELEASES }); // where GitHub leads
    if (url === `${RELEASES}/download/v${newest}/${FILE}`) return new Response(file);
    const call = `${init.method} ${url.replace('https://api.cloudflare.com/client/v4/accounts/acc/workers/', '')}`;
    family.cloudflare.push({ call, body: init.body });
    const answer = (result, status = 200) => Response.json({ success: status < 300, result, errors: status < 300 ? [] : [{ code: 10000, message: 'Authentication error' }] }, { status });
    const token = init.headers.authorization.replace('Bearer ', '');
    if (token !== (call.startsWith('POST assets/') ? 'session' : 'update-key')) return answer(null, 403);
    const hashes = call.endsWith('assets-upload-session') && Object.values(JSON.parse(init.body).manifest).map((entry) => entry.hash);
    switch (call) {
      case 'POST scripts/homehours/assets-upload-session': return answer({ jwt: 'session', buckets: [hashes.slice(0, 3), hashes.slice(3)] });
      case 'POST assets/upload?base64=true': return family.cloudflare.filter((other) => other.call === call).length === 1 ? answer({}, 202) : answer({ jwt: 'receipt' }, 201);
      case 'GET scripts/homehours/schedules': case 'PUT scripts/homehours/schedules': case 'PUT scripts/homehours?bindings_inherit=strict': return answer({});
      default: throw new Error(`Cloudflare has no ${call}`);
    }
  };
  return family;
}

test('a family puts itself on a new release: the server, the web page and the program for the PCs', async () => {
  const family = await startOld('1.2.0', release);
  await family.timer();
  family.pass(300); await family.timer(); // nothing is asked twice within the hour
  assert.deepEqual(family.cloudflare.map(({ call }) => call), [
    'POST scripts/homehours/assets-upload-session', 'POST assets/upload?base64=true', 'POST assets/upload?base64=true',
    'PUT scripts/homehours/schedules', 'PUT scripts/homehours?bindings_inherit=strict',
  ]);

  const [session, first, second, , upload] = family.cloudflare.map(({ body }) => body);
  const { manifest } = JSON.parse(session);
  assert.deepEqual(Object.keys(manifest).sort(), ['/HomeHours.exe', '/app.js', '/icon.svg', '/index.html', '/setup.html', '/setup.js', '/style.css']);
  for (const [path, { hash, size }] of Object.entries(manifest)) {
    const sent = Buffer.from(await (first.get(hash) ?? second.get(hash)).text(), 'base64');
    assert.deepEqual(sent, path === '/HomeHours.exe' ? program : readFileSync(new URL(`../public${path}`, import.meta.url)), path);
    assert.equal(size, sent.length);
  }

  const metadata = JSON.parse(upload.get('metadata'));
  assert.equal(metadata.main_module, 'index.js');
  assert.equal(metadata.assets.jwt, 'receipt');
  assert.match(metadata.assets.config._headers, /Content-Security-Policy/);
  assert.deepEqual(metadata.keep_bindings, ['secret_text', 'secret_key'], "the bot's token stays");
  assert.deepEqual(metadata.bindings.filter(({ type }) => type === 'inherit').map(({ name }) => name), ['DB', 'ACCOUNT'], 'the data stays');
  assert.deepEqual(metadata.bindings.filter(({ type }) => type === 'plain_text').map(({ text }) => text), ['1.2.0', sha256(program)]);
  for (const name of readdirSync(new URL('../src', import.meta.url)))
    assert.equal(await upload.get(name).text(), readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8'), name);

  assert.equal(family.told(/1\.2\.0/).length, 0, 'not announced before it runs');
  Object.assign(family.env, { AGENT_VERSION: '1.2.0', AGENT_HASH: sha256(program) }); // what Cloudflare does with the upload
  const before = family.telegram.length;
  family.pass(300); await family.timer(); family.pass(3600); await family.timer();
  assert.equal(family.told(/đã lên bản <b>1\.2\.0<\/b>/).length, 1);
  assert.deepEqual(family.telegram.slice(before).filter((call) => call.method !== 'sendMessage').map((call) => call.method), ['setWebhook', 'setMyCommands']);
  assert.equal(family.cloudflare.length, 5, 'and it stays there');
  assert.deepEqual((await family.sync()).latest, { version: '1.2.0', hash: sha256(program) }, 'the PC hears of it at its next call');
});

test('only what the maker signed, under its own version, is put up; the parents hear once that it does not work', async () => {
  const stranger = generateKeyPairSync('ed25519');
  for (const [file, reason] of [[pack('1.2.0', program, stranger.privateKey), /not signed by the maker/], [pack('1.1.5', program, maker.privateKey), /contains 1\.1\.5/]]) {
    const family = await startOld('1.2.0', file);
    const told = [];
    for (let hour = 0; hour < 5; hour++) {
      await assert.rejects(family.timer(), reason);
      told.push(family.told(/Đã có HomeHours <b>1\.2\.0<\/b>/).length);
      family.pass(3600);
    }
    assert.equal(family.cloudflare.length, 0);
    assert.deepEqual(told, [0, 0, 1, 1, 1]);
  }
});

test('a family without an update key hears of each release once, with the way to get it', async () => {
  const family = await startOld('1.2.0', null, null);
  for (let hour = 0; hour < 3; hour++) { await family.timer(); family.pass(3600); }
  assert.equal(family.cloudflare.length, 0);
  const [message, ...more] = family.told(/HomeHours <b>1\.2\.0<\/b>/);
  assert.equal(more.length, 0);
  assert.match(message.text, /archive\/refs\/tags\/v1\.2\.0\.zip[\s\S]*setup\.cmd/);
});

test('a timed job that fails does not keep an update away, since it may bring the repair', async () => {
  const family = await startOld('1.2.0', release);
  await family.query("UPDATE device SET offset = 'broken'");
  await family.timer();
  assert.equal(family.cloudflare.length, 5);
  family.pass(300);
  await assert.rejects(family.timer(), RangeError, 'the jobs follow in the next run');
});

test('without a newer release nothing happens', async () => {
  for (const newest of [undefined, '1.0.9', '1.1.0']) {
    const family = await startOld(newest);
    const before = family.telegram.length;
    await family.timer();
    assert.deepEqual([family.cloudflare.length, family.telegram.length], [0, before]);
  }
  assert.ok(isNewer('1.10.0', '1.9.9') && !isNewer('1.9.9', '1.10.0') && !isNewer('1.2.0', '1.2.0'));
});

test('the deploy script learns whether the update key works', async () => {
  for (const [key, works] of [['update-key', true], ['wrong', false], [null, null]]) {
    const family = await startOld(undefined, undefined, key);
    assert.equal((await (await family.request('/connect', { headers: { 'x-claim': 'claim-code' } })).json()).updates, works);
  }
});
