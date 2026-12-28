// Makes the one file that a release is. It holds what "wrangler deploy" sends, so an update ends up like a deploy by hand.

import { createHash, sign } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

const at = (path) => new URL(path, import.meta.url);
const read = (path) => readFileSync(at(path), 'utf8');
const TYPES = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', svg: 'image/svg+xml', exe: 'application/octet-stream',
};

export function pack(version, program, key) {
  const config = read('wrangler.toml');
  const shape = config.match(/^(\[.+\]|\w+)/gm).join(' ');
  if (shape !== 'name main compatibility_date [assets] directory binding [triggers] crons [[d1_databases]] binding database_name database_id')
    throw new Error('wrangler.toml has something new. Teach pack.mjs to put it in the release too, otherwise only a deploy by hand gets it.');

  // The files follow the JSON as they are, and the JSON says where each one lies. On Cloudflare's free plan a run has 10 ms of
  // computing time: an update takes 6 to 8 of them this way, and 5 more with the files inside the JSON.
  const parts = [];
  let length = 0;
  const put = (bytes) => { parts.push(bytes); return [length, length += bytes.length]; };

  const files = {}, manifest = {};
  for (const name of new Set([...readdirSync(at('public')), 'HomeHours.exe'])) {
    if (name === '_headers') continue; // belongs to the settings below
    const type = TYPES[name.split('.').pop()];
    if (!type) throw new Error(`public/${name}: pack.mjs does not know its type`);
    const bytes = name === 'HomeHours.exe' ? program : readFileSync(at(`public/${name}`));
    const hash = createHash('sha256').update(bytes).update(type).digest('hex').slice(0, 32);
    files[hash] = { type, at: put(Buffer.from(bytes.toString('base64'))) }; // the form in which Cloudflare wants it
    manifest[`/${name}`] = { hash, size: bytes.length };
  }

  const head = JSON.stringify({
    version, files, manifest,
    schema: read('schema.sql').replace(/--.*/g, '').split(';').map((sql) => sql.trim()).filter(Boolean),
    schedules: JSON.parse(/^crons = (.+)$/m.exec(config)[1]).map((cron) => ({ cron })),
    // shortcut: the server uses no npm packages, so its files go up as they are; bundle them first once it does.
    modules: Object.fromEntries(readdirSync(at('src')).map((name) => [name, put(readFileSync(at(`src/${name}`)))])),
    metadata: {
      main_module: 'index.js', compatibility_date: /^compatibility_date = "(.+)"$/m.exec(config)[1],
      bindings: [
        { type: 'inherit', name: 'DB' }, { type: 'inherit', name: 'ACCOUNT' }, { type: 'assets', name: 'ASSETS' },
        { type: 'plain_text', name: 'AGENT_VERSION', text: version },
        { type: 'plain_text', name: 'AGENT_HASH', text: createHash('sha256').update(program).digest('hex') },
      ],
      keep_bindings: ['secret_text', 'secret_key'],
      assets: { config: { _headers: read('public/_headers') } },
    },
  });
  const body = Buffer.concat([Buffer.from(`${head}\n`), ...parts]);
  return Buffer.concat([sign(null, createHash('sha256').update(body).digest(), key), body]);
}
