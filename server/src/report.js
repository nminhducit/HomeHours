// Figures from the activity log, and the texts made of them.

import { t } from './i18n.js';
import { dayOfWeek, localDate, shiftDate } from './rules.js';
import { all, one } from './store.js';
import { escape } from './telegram.js';

const SECONDS = `(strftime('%s', stop) - strftime('%s', start))`;
const STUDY = `SUM(CASE WHEN mode = 'study' THEN ${SECONDS} ELSE 0 END)`;
const PLAY = `SUM(CASE WHEN mode <> 'study' THEN ${SECONDS} ELSE 0 END)`; // extra time counts as play here

export const daysUsed = (env, child, from, to) =>
  all(env.DB, `SELECT day, ${STUDY} AS study, ${PLAY} AS play, MIN(start) AS first, MAX(stop) AS last
    FROM usage WHERE child = ? AND day BETWEEN ? AND ? GROUP BY day ORDER BY day`, child, from, to);

export const topUses = (env, child, from, to, column, limit) =>
  all(env.DB, `SELECT ${column === 'title' ? 'title' : 'app'} AS label, ${STUDY} AS study, ${PLAY} AS play
    FROM usage WHERE child = ? AND day BETWEEN ? AND ? AND label <> '' GROUP BY label
    HAVING study + play >= 60 ORDER BY study + play DESC LIMIT ?`, child, from, to, limit);

export const timeline = (env, child, day) =>
  all(env.DB, `SELECT start, stop, mode, app, title FROM usage WHERE child = ?1 AND day = ?2 AND ${SECONDS} >= 60
    UNION ALL SELECT time, time, 'event', '', text FROM event WHERE child = ?1 AND day = ?2 ORDER BY start`, child, day);

export function duration(seconds, lang = 'vi') {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return lang === 'en' ? `${minutes} min` : `${minutes} phút`;
  const rest = String(minutes % 60).padStart(2, '0');
  return lang === 'en' ? `${Math.floor(minutes / 60)}h ${rest}` : `${Math.floor(minutes / 60)} giờ ${rest}`;
}
const shortDate = (date) => `${date.slice(8)}/${date.slice(5, 7)}`;
const appName = (app) => app.replace(/ \([^)]*\)$/, '');
const list = (uses, lang, name = (x) => x) => uses.map((use) => `• ${escape(name(use.label))}: ${duration(use.study + use.play, lang)}`).join('\n');

export async function dayReport(env, child, date, lang = 'vi') {
  const m = t(lang);
  const [[day], apps, pages, events] = await Promise.all([
    daysUsed(env, child.id, date, date), topUses(env, child.id, date, date, 'app', 5), topUses(env, child.id, date, date, 'title', 5),
    all(env.DB, `SELECT time, text FROM event WHERE child = ? AND day = ? AND kind NOT IN ('signin', 'closed') ORDER BY id DESC LIMIT 5`, child.id, date),
  ]);
  const title = `<b>${escape(child.name)}</b>, ${shortDate(date)}`;
  if (!day) return `${title}\n${m.notUsedDay}`;
  return [
    title, m.dayUsage(duration(day.study, lang), duration(day.play, lang), day.first.slice(0, 5), day.last.slice(0, 5)),
    apps.length && `\n<b>${m.hApps}</b>\n${list(apps, lang, appName)}`,
    pages.length && `\n<b>${m.hPages}</b>\n${list(pages, lang)}`,
    events.length && `\n<b>${m.hNotes}</b>\n${events.reverse().map((e) => `• ${e.time.slice(0, 5)} ${escape(e.text)}`).join('\n')}`,
  ].filter(Boolean).join('\n');
}

// A short line for the nightly message; the detail button opens the full report. Null when the PC was not used that day.
export async function dailyDigest(env, child, date, lang = 'vi') {
  const m = t(lang);
  const [[day], apps, alerts] = await Promise.all([
    daysUsed(env, child.id, date, date),
    topUses(env, child.id, date, date, 'app', 1),
    one(env.DB, `SELECT COUNT(*) AS n FROM event WHERE child = ? AND day = ? AND kind IN
      ('bad_site', 'bypass', 'vpn', 'network', 'companion', 'safe_mode', 'clock', 'admin_rights', 'elevated')`, child.id, date),
  ]);
  if (!day) return null;
  const top = apps[0] ? m.digestTop(escape(appName(apps[0].label))) : '';
  const warn = alerts.n > 0 ? m.digestWarn(alerts.n) : '';
  return m.digest(escape(child.name), shortDate(date), duration(day.study, lang), duration(day.play, lang), `${top}${warn}`);
}

const compare = (now, before, lang) => {
  const m = t(lang);
  const change = Math.round((now - before) / 60);
  if (!before) return '';
  return Math.abs(change) < 5 ? m.cmpSame : (change > 0 ? m.cmpMore : m.cmpLess)(duration(Math.abs(change) * 60, lang));
};

export async function weekReport(env, child, now, lang = 'vi') {
  const m = t(lang);
  const today = localDate(now, child.offset);
  const monday = shiftDate(today, -dayOfWeek(today));
  const [days, before, apps, pages, alerts, asks] = await Promise.all([
    daysUsed(env, child.id, monday, today),
    daysUsed(env, child.id, shiftDate(monday, -7), shiftDate(today, -7)),
    topUses(env, child.id, monday, today, 'app', 5), topUses(env, child.id, monday, today, 'title', 5),
    all(env.DB, `SELECT text, COUNT(*) AS times FROM event WHERE child = ? AND day >= ? AND kind IN
      ('bad_site', 'bypass', 'vpn', 'network', 'companion', 'safe_mode', 'gap', 'clock', 'admin_rights', 'elevated')
      GROUP BY text ORDER BY times DESC LIMIT 6`, child.id, monday),
    one(env.DB, `SELECT COUNT(*) AS asked, SUM(answer IS NOT NULL AND answer <> 'no') AS given FROM ask WHERE child = ? AND kind = 'time' AND at >= ?`,
      child.id, Date.parse(`${monday}T00:00:00Z`) / 1000 - child.offset * 60),
  ]);
  const title = m.weekTitle(shortDate(monday), shortDate(today), escape(child.name));
  if (!days.length) return `${title}\n${m.notUsedWeek}`;

  const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);
  const longest = Math.max(...days.map((day) => day.study + day.play));
  const blocks = (seconds) => Math.round((seconds / longest) * 10);
  const chart = days.map((day) => {
    const name = m.daysShort[dayOfWeek(day.day)];
    return `${name} ${'🟦'.repeat(blocks(day.study))}${'🟧'.repeat(blocks(day.play))} ${duration(day.study + day.play, lang)}`;
  });
  return [
    title,
    `${m.wStudy(duration(sum(days, 'study'), lang))}${compare(sum(days, 'study'), sum(before, 'study'), lang)}`,
    `${m.wPlay(duration(sum(days, 'play'), lang))}${compare(sum(days, 'play'), sum(before, 'play'), lang)}`,
    `\n${chart.join('\n')}\n${m.legend}`,
    apps.length && `\n<b>${m.hMostUsed}</b>\n${list(apps, lang, appName)}`,
    pages.length && `\n<b>${m.hPagesLongest}</b>\n${list(pages, lang)}`,
    alerts.length ? `\n<b>${m.hWorthNoting}</b>\n${alerts.map((a) => `• ${escape(a.text)}${a.times > 1 ? ` (${a.times}${lang === 'en' ? '×' : ' lần'})` : ''}`).join('\n')}` : `\n${m.nothingUnusual}`,
    asks.asked > 0 && `\n${m.asksLine(asks.asked, asks.given ?? 0)}`,
  ].filter(Boolean).join('\n');
}

// ----- The log as a spreadsheet -----

const cell = (value) => { // a page title that starts with = must not run as a formula
  const text = String(value).replace(/^[=+\-@\t]+/, '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

// Google Sheets reads at most 50,000 cells or 2 MB per formula. 8 columns times 5,000 rows stays below both.
export async function logAsCsv(env, { month, child }, lang = 'vi') {
  const m = t(lang);
  const rows = await all(env.DB, `SELECT * FROM (
      SELECT day, start, stop, child.name AS who, mode, app, title FROM usage JOIN child ON child.id = usage.child
        WHERE day LIKE ?1 AND (?2 = 0 OR child.id = ?2)
      UNION ALL SELECT day, time, time, COALESCE(child.name, device.name), 'event', event.text, '' FROM event
        LEFT JOIN child ON child.id = event.child JOIN device ON device.id = event.device
        WHERE day LIKE ?1 AND (?2 = 0 OR event.child = ?2)
    ) ORDER BY day DESC, start DESC LIMIT 5000`, `${/^\d{4}-\d\d$/.test(month ?? '') ? month : ''}%`, Number(child) || 0);
  const minutes = (row) => Math.round((Date.parse(`2000-01-01T${row.stop}Z`) - Date.parse(`2000-01-01T${row.start}Z`)) / 6e3) / 10;
  const modes = { study: m.csvStudy, play: m.csvPlay, extra: m.csvExtra };
  return [m.csvHeader, ...rows.map((row) =>
    [row.day, row.start, row.stop, minutes(row), row.who, modes[row.mode] ?? m.csvEvent, row.app, row.title].map(cell).join(','))].join('\n');
}
