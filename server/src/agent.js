// What the children's PCs talk to. A PC pairs once with a code, then calls sync every few seconds.

import { askButtons, describeAsk, takeCode } from './actions.js';
import { t } from './i18n.js';
import { alertParents, describeEvent } from './notices.js';
import { defaultRules, localClock, localDate } from './rules.js';
import { all, claimOnce, getValue, hash, newCode, newSecret, one, run } from './store.js';
import { escape, tellParents } from './telegram.js';

const json = (data, status = 200) => Response.json(data, { status });
// The child can influence every text that comes from a PC.
const clean = (text, length = 150) => String(text ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, ' ').trim().slice(0, length);

export async function pair(request, env, now) {
  const body = await request.json();
  if (!Array.isArray(body.accounts) || !body.accounts.length || body.accounts.length > 10) return json({ error: 'Chưa chọn tài khoản của con' }, 400);
  if (!await takeCode(env, 'pair', body.code, now)) return json({ error: 'Mã không đúng hoặc đã hết hạn. Nhắn "thêm máy" cho bot để lấy mã mới.' }, 404);

  const secret = newSecret();
  const removeKey = newCode(8);
  const pc = clean(body.pc, 40) || 'Máy tính';
  const { id } = await one(env.DB, 'INSERT INTO device (name, secret_hash, remove_key, added, seen, offset, version) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
    pc, await hash(secret), removeKey, now, now, Number(body.offset) || 0, clean(body.version, 20));
  const children = [];
  for (const account of body.accounts) {
    const rules = defaultRules((account.programs ?? []).slice(0, 200).map((p) => ({ id: clean(p.id, 200), name: clean(p.name, 80) })));
    await run(env.DB, 'INSERT INTO child (device, sid, name, rules) VALUES (?, ?, ?, ?)', id, account.sid, clean(account.name, 40), JSON.stringify(rules));
    children.push({ sid: account.sid, rev: 1, rules });
  }
  const lang = await getValue(env.DB, 'lang') ?? 'vi';
  await tellParents(env, t(lang).paired(escape(pc), escape(body.accounts.map((a) => clean(a.name, 40)).join(', ')), removeKey));
  return json({ device: id, secret, removeHash: await hash(removeKey), children, now });
}

async function authenticate(request, env) {
  const [id, secret] = (request.headers.get('authorization') ?? '').replace('Bearer ', '').split('.');
  return secret ? one(env.DB, 'SELECT * FROM device WHERE id = ? AND secret_hash = ?', Number(id) || 0, await hash(secret)) : null;
}

export async function sync(request, env, now) {
  const device = await authenticate(request, env);
  if (!device) return json({ error: 'unknown device' }, 401);
  const body = await request.json();
  const children = await all(env.DB, 'SELECT id, sid, name, rules, rev, applied FROM child WHERE device = ?', device.id);
  const bySid = new Map(children.map((child) => [child.sid, child]));

  const net = judgeNetwork(request.cf, JSON.parse(device.net), children.some((child) => JSON.parse(child.rules).allowVpn));
  await run(env.DB, 'UPDATE device SET seen = ?, online = ?, offset = ?, version = ?, net = ?, checks = ? WHERE id = ?', now, body.goodbye ? 0 : 1,
    Number(body.offset) || 0, clean(body.version, 20), JSON.stringify(net), JSON.stringify((body.checks ?? []).slice(0, 20).map((c) => clean(c, 200))), device.id);

  const active = bySid.get(body.session?.sid);
  if (active) await saveState(env, now, device, active, body.session);
  for (const child of children) await saveUsage(env, child, (body.usage ?? []).filter((row) => row.sid === child.sid));
  await saveEvents(env, now, device, bySid, body.events ?? []);
  for (const ask of body.asks ?? []) if (bySid.has(ask.sid)) await saveAsk(env, now, bySid.get(ask.sid), ask);
  if (!net.ok) await reportNetwork(env, now, device, active, net);
  if (body.goodbye === 'removed') await alertParents(env, now, device.id, device.name, 'removed', describeEvent('removed', '', await getValue(env.DB, 'lang') ?? 'vi'));

  // Rules travel only when the PC has older ones.
  const changed = [];
  for (const child of children) {
    const has = Number(body.revs?.[child.sid] ?? 0);
    if (has !== child.rev) changed.push({ sid: child.sid, rev: child.rev, rules: JSON.parse(child.rules) });
    if (has !== child.applied) await run(env.DB, 'UPDATE child SET applied = ? WHERE id = ?', has, child.id);
  }
  if (body.shown?.length) await run(env.DB, 'DELETE FROM notice WHERE id IN (SELECT value FROM json_each(?)) AND child IN (SELECT id FROM child WHERE device = ?)', JSON.stringify(body.shown), device.id);
  const notices = active ? await all(env.DB, 'SELECT id, text FROM notice WHERE child = ? ORDER BY id LIMIT 5', active.id) : [];
  const lang = await getValue(env.DB, 'lang') ?? 'vi';
  return json({ now, lang, netOk: net.ok, children: changed, notices, latest: env.AGENT_VERSION ? { version: env.AGENT_VERSION, hash: env.AGENT_HASH } : null });
}

async function saveState(env, now, device, child, session) {
  const state = { mode: clean(session.mode, 10), left: Number(session.left) || 0, app: clean(session.app), title: clean(session.title),
    play: Number(session.play) || 0, study: Number(session.study) || 0, at: now };
  await run(env.DB, 'UPDATE child SET state = ? WHERE id = ?', JSON.stringify(state), child.id);
  if (await claimOnce(env.DB, `hello:${child.id}:${localDate(now, device.offset)}`, now)) {
    await tellParents(env, t(await getValue(env.DB, 'lang') ?? 'vi').opened(escape(child.name), localClock(now, device.offset)));
  }
}

// One statement for any number of rows. The last row grows while the child stays in one window, so it comes again with a later end.
const saveUsage = (env, child, rows) => rows.length && run(env.DB, `INSERT INTO usage (child, seq, day, start, stop, mode, app, title)
  SELECT ?1, value ->> 0, value ->> 1, value ->> 2, value ->> 3, value ->> 4, value ->> 5, value ->> 6 FROM json_each(?2) WHERE true
  ON CONFLICT (child, seq) DO UPDATE SET stop = excluded.stop WHERE excluded.stop > stop`,
  child.id, JSON.stringify(rows.slice(0, 500).map((r) => [Number(r.seq), clean(r.day, 10), clean(r.start, 8), clean(r.stop, 8), clean(r.mode, 10), clean(r.app), clean(r.title)])));

async function saveEvents(env, now, device, bySid, events) {
  if (!events.length) return;
  const lang = await getValue(env.DB, 'lang') ?? 'vi';
  const rows = events.slice(0, 100).map((event) => {
    const child = bySid.get(event.sid);
    return [Number(event.seq), child?.id ?? null, localDate(event.at, device.offset), localClock(event.at, device.offset), clean(event.kind, 20), describeEvent(event.kind, clean(event.what), lang)];
  });
  const fresh = await all(env.DB, `INSERT INTO event (device, seq, child, day, time, kind, text)
    SELECT ?1, value ->> 0, value ->> 1, value ->> 2, value ->> 3, value ->> 4, value ->> 5 FROM json_each(?2) WHERE true
    ON CONFLICT (device, seq) DO NOTHING RETURNING child, kind, text`, device.id, JSON.stringify(rows));
  const names = new Map([...bySid.values()].map((child) => [child.id, child.name]));
  for (const event of fresh) await alertParents(env, now, device.id, names.get(event.child) ?? device.name, event.kind, event.text);
}

async function saveAsk(env, now, child, ask) {
  const what = ask.kind === 'time' ? { minutes: Math.min(Number(ask.minutes) || 30, 240), reason: clean(ask.reason, 200) }
    : ask.kind === 'site' ? { site: clean(ask.site, 100), reason: clean(ask.reason, 200) }
      : { id: clean(ask.id, 200), name: clean(ask.name, 80) };
  const kind = ['time', 'site'].includes(ask.kind) ? ask.kind : 'app';
  const saved = await one(env.DB, 'INSERT INTO ask (child, seq, kind, what, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id, kind',
    child.id, Number(ask.seq), kind, JSON.stringify(what), now);
  if (!saved) return;
  const lang = await getValue(env.DB, 'lang') ?? 'vi';
  const messages = await tellParents(env, `🙋 <b>${escape(child.name)}</b> ${describeAsk(saved, what, lang)}`, askButtons(saved, lang));
  await run(env.DB, 'UPDATE ask SET messages = ? WHERE id = ?', JSON.stringify(messages), saved.id);
}

// ----- Is the PC behind a VPN? -----

// Cloudflare tells which country and which company's network a call comes from. A VPN moves both.
const DATA_CENTER = /vpn|proxy|hosting|data ?cent|server|cloud|\bvps\b|colo|m247|datacamp|\bovh|hetzner|digital ?ocean|linode|akamai|vultr|constant company|choopa|leaseweb|contabo|amazon|google|microsoft|oracle|psychz|quadranet|clouvider|cdn77|packethub|tzulo|hostroyale|zenlayer|g-?core|gthost|mullvad|surfshark|windscribe|proton/i;

export function judgeNetwork(cf, known, vpnAllowed) {
  const here = { country: cf?.country ?? known.country ?? '', asn: cf?.asn ? `AS${cf.asn}` : '', org: clean(cf?.asOrganization, 60) };
  const home = known.home ?? here.country; // the country of the first contact
  const trusted = known.trusted ?? [];
  const ok = vpnAllowed || !here.asn || trusted.includes(here.asn) || (here.country === home && !DATA_CENTER.test(here.org));
  return { ...here, home, trusted, ok: Boolean(ok) };
}

async function reportNetwork(env, now, device, child, net) {
  const lang = await getValue(env.DB, 'lang') ?? 'vi';
  const text = describeEvent('network', `${net.org || net.asn}, ${net.country}`, lang);
  await alertParents(env, now, device.id, child?.name ?? device.name, 'network', text, [[{ text: t(lang).netTrustBtn, callback_data: `net:${device.id}:${net.asn}` }]]);
}
