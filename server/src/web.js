// What the web page talks to. Telegram vouches for who opened it, so there is no password.

import { addTime, answerAsk, createCode, describeAsk, editRules, forgetDevice, getChild, lockNow, showToChild, takeCode, undo, unlock } from './actions.js';
import { sheetFormula } from './bot.js';
import { daysUsed, timeline, topUses } from './report.js';
import { dayOfWeek, localDate, shiftDate } from './rules.js';
import { all, getValue, hash, hmac, hmacHex, newSecret, one, run } from './store.js';

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const MONTH = 30 * 86400;

export async function handleWeb(request, env, now, url) {
  const path = url.pathname.slice('/web/'.length).split('/');
  if (path[0] === 'enter') return enter(request, env, now);
  const token = (request.headers.get('authorization') ?? '').replace('Bearer ', '');
  const parent = await one(env.DB, 'SELECT parent.* FROM session JOIN parent USING (chat) WHERE hash = ? AND until > ?', await hash(token), now);
  if (!parent) return json({ error: 'Phiên đã hết. Mở lại từ Telegram nhé.' }, 401);
  const body = request.method === 'GET' ? {} : await request.json();
  try { return json(await route(request.method, path, { env, now, url, parent, body }) ?? { ok: true }); }
  catch (problem) { return json({ error: problem.message }, 400); }
}

async function enter(request, env, now) {
  const { telegram, code } = await request.json();
  const chat = telegram ? await readTelegramUser(telegram, env.BOT_TOKEN, now) : (await takeCode(env, 'login', code ?? '', now))?.chat;
  if (!chat || !await one(env.DB, 'SELECT 1 FROM parent WHERE chat = ?', chat)) return json({ error: 'Bạn chưa được mời vào nhóm quản lý, hoặc liên kết đã hết hạn.' }, 403);
  const token = newSecret();
  await run(env.DB, 'INSERT INTO session (hash, chat, until) VALUES (?, ?, ?)', await hash(token), chat, now + MONTH);
  return json({ token });
}

// Telegram signs what it hands to the page: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
export async function readTelegramUser(data, botToken, now) {
  const fields = new URLSearchParams(data);
  const signature = fields.get('hash');
  fields.delete('hash');
  const text = [...fields].map(([key, value]) => `${key}=${value}`).sort().join('\n');
  const genuine = signature && signature === await hmacHex(await hmac('WebAppData', botToken), text);
  return genuine && now - Number(fields.get('auth_date')) < 86400 ? JSON.parse(fields.get('user')).id : null;
}

async function route(method, [what, id, action], { env, now, url, parent, body }) {
  if (method === 'GET' && what === 'home') return home(env, now, url);
  if (what === 'child') {
    const child = await getChild(env, Number(id));
    if (!child) throw new Error('Không còn tài khoản này');
    if (method === 'GET' && action === 'report') return report(env, child, url.searchParams.get('day') ?? localDate(now, child.offset));
    if (method === 'POST' && action === 'rules') return { undo: await editRules(env, child.id, now, body) };
    if (method === 'POST' && action === 'extra') return { undo: await addTime(env, child.id, now, Math.min(Math.max(Number(body.minutes) || 0, 1), 600)) };
    if (method === 'POST' && action === 'lock') return { undo: await lockNow(env, child.id, now) };
    if (method === 'POST' && action === 'unlock') return { undo: await unlock(env, child.id, now) };
    if (method === 'POST' && action === 'say') return void await showToChild(env, child.id, now, body.text);
    if (method === 'POST' && action === 'name') return void await run(env.DB, 'UPDATE child SET name = ? WHERE id = ?', String(body.name).trim().slice(0, 40) || child.name, child.id);
  }
  if (method === 'POST' && what === 'undo') { if (!await undo(env, Number(id))) throw new Error('Đã có thay đổi mới hơn'); return null; }
  if (method === 'POST' && what === 'ask') { if (!await answerAsk(env, Number(id), String(body.answer), parent.name, now)) throw new Error('Đã có người trả lời rồi'); return null; }
  if (method === 'POST' && what === 'pair') return { address: `${url.origin.replace('https://', '')}/s/${await createCode(env, 'pair', parent.chat, now, 86400)}` };
  if (method === 'DELETE' && what === 'device') return void await forgetDevice(env, Number(id));
  if (method === 'DELETE' && what === 'parent') {
    if (Number(id) === parent.chat) throw new Error('Không tự gỡ mình được');
    await run(env.DB, 'DELETE FROM session WHERE chat = ?', Number(id));
    return void await run(env.DB, 'DELETE FROM parent WHERE chat = ?', Number(id));
  }
  throw new Error('Không có mục này');
}

async function home(env, now, url) {
  const lang = await getValue(env.DB, 'lang') ?? 'vi';
  const [children, asks, events, devices, parents, formula] = await Promise.all([
    all(env.DB, 'SELECT child.*, device.name AS pc, device.online, device.seen, device.offset FROM child JOIN device ON device.id = child.device ORDER BY child.id'),
    all(env.DB, 'SELECT ask.id, ask.child, ask.kind, ask.what, ask.at FROM ask JOIN child ON child.id = ask.child WHERE answer IS NULL AND at > ? ORDER BY ask.id DESC LIMIT 20', now - 86400),
    all(env.DB, 'SELECT child, device, day, time, kind, text FROM event ORDER BY id DESC LIMIT 40'),
    all(env.DB, 'SELECT id, name, seen, online, version, net, checks, remove_key AS removeKey FROM device ORDER BY id'),
    all(env.DB, 'SELECT chat, name FROM parent ORDER BY added'),
    sheetFormula(env, url.origin),
  ]);
  return {
    now, lang, formula, parents, events,
    asks: asks.map((ask) => ({ ...ask, what: JSON.parse(ask.what), text: describeAsk(ask, JSON.parse(ask.what), lang).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') })),
    devices: devices.map((device) => ({ ...device, net: JSON.parse(device.net), checks: JSON.parse(device.checks) })),
    children: await Promise.all(children.map(async ({ rules, state, ...child }) => {
      const today = localDate(now, child.offset);
      const [used] = await daysUsed(env, child.id, today, today);
      return { ...child, today, rules: JSON.parse(rules), state: JSON.parse(state), used: used ?? { study: 0, play: 0 } };
    })),
  };
}

async function report(env, child, day) {
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) throw new Error('Ngày chưa đúng');
  const monday = shiftDate(day, -dayOfWeek(day));
  const [week, apps, pages, rows] = await Promise.all([
    daysUsed(env, child.id, monday, shiftDate(monday, 6)), topUses(env, child.id, day, day, 'app', 12), topUses(env, child.id, day, day, 'title', 15), timeline(env, child.id, day),
  ]);
  return { day, monday, week, apps, pages, timeline: rows };
}
