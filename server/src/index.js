// Entry point: sends each request to the part that answers it, and runs the timed jobs.

import { pair, sync } from './agent.js';
import { handleUpdate } from './bot.js';
import { commandList, t } from './i18n.js';
import { alertParents, describeEvent } from './notices.js';
import { dailyDigest, logAsCsv, weekReport } from './report.js';
import { dayOfWeek, localClock, localDate, shiftDate } from './rules.js';
import { all, claimOnce, getValue, run } from './store.js';
import { call, tellParents } from './telegram.js';
import { handleWeb } from './web.js';

const seconds = () => Math.floor(Date.now() / 1000);

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    const now = env.NOW?.() ?? seconds();
    const { pathname } = url;
    if (request.method === 'POST' && pathname === '/telegram') {
      if (request.headers.get('x-telegram-bot-api-secret-token') !== env.HOOK_SECRET) return new Response('', { status: 403 });
      // Telegram repeats an update until it gets a 200, so a failure is logged here and not sent back.
      await handleUpdate(await request.json(), env, now, url.origin).catch((error) => console.error(error.stack));
      return new Response('ok');
    }
    if (request.method === 'POST' && pathname === '/connect') return connect(request, env, url);
    if (request.method === 'POST' && pathname === '/agent/pair') return pair(request, env, now);
    if (request.method === 'POST' && pathname === '/agent/sync') return sync(request, env, now);
    if (pathname.startsWith('/web/')) return handleWeb(request, env, now, url);
    if (pathname === '/log.csv') return logFile(env, url);
    const setup = /^\/s\/([A-Za-z0-9]{8})(\/HomeHours\.exe)?$/.exec(pathname);
    if (setup) return setup[2] ? program(env, url, setup[1]) : env.ASSETS.fetch(new Request(new URL('/setup', url)));
    return new Response('Không có trang này', { status: 404 });
  },

  async scheduled(event, env) { await timedJobs(env, env.NOW?.() ?? seconds()); },
};

// deploy.mjs calls this once the server runs. The bot's token never leaves Cloudflare.
async function connect(request, env, url) {
  if (!env.CLAIM || request.headers.get('x-claim') !== env.CLAIM) return new Response('', { status: 403 });
  const bot = await call(env, 'getMe', {});
  if (!bot) return Response.json({ error: 'Telegram không nhận token này' }, { status: 400 });
  await call(env, 'setWebhook', { url: `${url.origin}/telegram`, secret_token: env.HOOK_SECRET, allowed_updates: ['message', 'callback_query'] });
  await call(env, 'setMyCommands', { commands: commandList(await getValue(env.DB, 'lang') ?? 'vi') });
  return Response.json({ bot: bot.username });
}

// The program carries the address of this server and the code at its end, so nobody has to type them.
// Windows ignores extra bytes after a program, and the program reads its own last line.
async function program(env, url, code) {
  const file = await env.ASSETS.fetch(new Request(new URL('/HomeHours.exe', url)));
  if (!file.ok) return new Response('Chưa có HomeHours.exe trên máy chủ', { status: 503 });
  const exe = new Uint8Array(await file.arrayBuffer());
  const note = new TextEncoder().encode(`\nHomeHours|${url.origin}|${code.toUpperCase()}`);
  const whole = new Uint8Array(exe.length + note.length);
  whole.set(exe);
  whole.set(note, exe.length);
  return new Response(whole, { headers: { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="HomeHours.exe"', 'cache-control': 'no-store' } });
}

async function logFile(env, url) {
  const key = await getValue(env.DB, 'csvKey');
  if (!key || url.searchParams.get('key') !== key) return new Response('Khoá không đúng', { status: 403 });
  const text = await logAsCsv(env, { month: url.searchParams.get('month'), child: url.searchParams.get('child') }, await getValue(env.DB, 'lang') ?? 'vi');
  return new Response(url.searchParams.has('download') ? `\ufeff${text}` : text, { headers: { // Excel needs the mark to read Vietnamese
    'content-type': 'text/csv; charset=utf-8', 'cache-control': 'no-store',
    ...(url.searchParams.has('download') && { 'content-disposition': 'attachment; filename="HomeHours.csv"' }),
  } });
}

export async function timedJobs(env, now) {
  const lang = await getValue(env.DB, 'lang') ?? 'vi';
  // A PC says goodbye when it shuts down. One that just stops talking was cut off.
  const lost = await all(env.DB, 'UPDATE device SET online = 0 WHERE online = 1 AND seen < ? RETURNING id, name, seen, offset', now - 300);
  for (const device of lost) {
    const text = describeEvent('silent', '', lang);
    await run(env.DB, `INSERT INTO event (device, child, seq, day, time, kind, text) VALUES (?, NULL, ?, ?, ?, 'silent', ?)`,
      device.id, -now, localDate(device.seen, device.offset), localClock(device.seen, device.offset), text);
    await alertParents(env, now, device.id, device.name, 'silent', text);
  }

  // Each evening a short line per child; Sunday instead brings the whole week.
  const origin = await getValue(env.DB, 'origin');
  const detail = origin ? [[{ text: t(lang).viewDetails, web_app: { url: `${origin}/#report` } }]] : null;
  for (const child of await all(env.DB, 'SELECT child.*, device.offset FROM child JOIN device ON device.id = child.device')) {
    const today = localDate(now, child.offset);
    const clock = localClock(now, child.offset);
    if (dayOfWeek(today) === 6) {
      if (clock >= '20:00' && await claimOnce(env.DB, `week:${child.id}:${today}`, now))
        await tellParents(env, await weekReport(env, child, now, lang), detail);
    } else if (clock >= '21:00' && await claimOnce(env.DB, `day:${child.id}:${today}`, now)) {
      const text = await dailyDigest(env, child, today, lang);
      if (text) await tellParents(env, text, detail);
    }
  }

  const today = localDate(now, 0);
  if (await claimOnce(env.DB, `clean:${today}`, now)) await clean(env, now, today);
}

const clean = (env, now, today) => env.DB.batch([
  ['DELETE FROM usage WHERE day < ?', shiftDate(today, -180)], ['DELETE FROM event WHERE day < ?', shiftDate(today, -180)], ['DELETE FROM ask WHERE at < ?', now - 180 * 86400],
  ['DELETE FROM ran WHERE at < ?', now - 8 * 86400], ['DELETE FROM undo WHERE at < ?', now - 7 * 86400], ['DELETE FROM notice WHERE at < ?', now - 2 * 86400],
  ['DELETE FROM code WHERE until < ?', now], ['DELETE FROM session WHERE until < ?', now],
].map(([sql, limit]) => env.DB.prepare(sql).bind(limit)));
