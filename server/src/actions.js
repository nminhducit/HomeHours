// Everything a parent can do. The bot and the web page both come through here, so they cannot disagree.

import { t } from './i18n.js';
import { applyEdit, endOfDay } from './rules.js';
import { newCode, one, run } from './store.js';
import { edit as editMessage, escape } from './telegram.js';

export const getChild = (env, id) =>
  one(env.DB, 'SELECT child.*, device.offset, device.name AS pc, device.online, device.seen FROM child JOIN device ON device.id = child.device WHERE child.id = ?', id);

// Applies one change to the rules and keeps the previous ones for undo. Returns the id to undo it with.
export async function changeRules(env, childId, now, change) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const child = await one(env.DB, 'SELECT rules, rev FROM child WHERE id = ?', childId);
    if (!child) throw new Error('Không còn tài khoản này');
    const rules = JSON.parse(child.rules);
    change(rules);
    const after = JSON.stringify(rules);
    if (after === child.rules) return null;
    const written = await run(env.DB, 'UPDATE child SET rules = ?, rev = rev + 1 WHERE id = ? AND rev = ?', after, childId, child.rev);
    if (!written.meta.changes) continue; // the other parent was faster: start again from their version
    return (await run(env.DB, 'INSERT INTO undo (child, rules, at) VALUES (?, ?, ?)', childId, child.rules, now)).meta.last_row_id;
  }
  throw new Error('Hai người đang sửa cùng lúc, thử lại nhé');
}

export const editRules = (env, childId, now, edit) => changeRules(env, childId, now, (rules) => applyEdit(rules, edit));

export const addTime = (env, childId, now, minutes) => changeRules(env, childId, now, (rules) => {
  rules.lockUntil = 0;
  rules.extraUntil = Math.max(now, rules.extraUntil) + minutes * 60;
});

export async function lockNow(env, childId, now) {
  const { offset } = await getChild(env, childId);
  return changeRules(env, childId, now, (rules) => { rules.extraUntil = 0; rules.lockUntil = endOfDay(now, offset); });
}

export const unlock = (env, childId, now) => changeRules(env, childId, now, (rules) => { rules.lockUntil = 0; });

export async function undo(env, undoId) {
  // Only the newest change can be undone, otherwise undoing an old one would wipe out what came after it.
  const saved = await one(env.DB, `DELETE FROM undo WHERE id = ?1 AND id = (SELECT MAX(id) FROM undo WHERE child = (SELECT child FROM undo WHERE id = ?1))
    RETURNING child, rules`, undoId);
  if (!saved) return false;
  await run(env.DB, 'UPDATE child SET rules = ?, rev = rev + 1 WHERE id = ?', saved.rules, saved.child);
  return true;
}

export const showToChild = (env, childId, now, text) =>
  run(env.DB, 'INSERT INTO notice (child, text, at) VALUES (?, ?, ?)', childId, String(text).slice(0, 500), now);

// ----- Questions from the child -----

export function describeAsk({ kind }, what, lang = 'vi') {
  const m = t(lang);
  const reason = what.reason ? m.askReason(escape(what.reason)) : '';
  if (kind === 'time') return m.askTime(what.minutes, reason);
  if (kind === 'site') return m.askSite(escape(what.site), reason);
  return m.askApp(escape(what.name));
}

export const askButtons = ({ id, kind }, lang = 'vi') => {
  const m = t(lang);
  return kind === 'time'
    ? [[15, 30, 60].map((minutes) => ({ text: m.askGiveMin(minutes), callback_data: `ask:${id}:${minutes}` })), [{ text: m.askNo, callback_data: `ask:${id}:no` }]]
    : [[{ text: m.askAllow, callback_data: `ask:${id}:yes` }, { text: m.askNo, callback_data: `ask:${id}:no` }]];
};

// The first answer counts. Returns the sentence that closes the question, or null when it was closed already.
export async function answerAsk(env, askId, answer, parentName, now, lang = 'vi') {
  const m = t(lang);
  const ask = await one(env.DB, 'UPDATE ask SET answer = ?, answered_by = ? WHERE id = ? AND answer IS NULL RETURNING *', answer, parentName, askId);
  if (!ask) return null;
  const what = JSON.parse(ask.what);
  const yes = answer !== 'no';

  if (ask.kind === 'time' && yes) await addTime(env, ask.child, now, Number(answer));
  if (ask.kind === 'site' && yes) await changeRules(env, ask.child, now, (rules) => applyEdit(rules, { studySites: [...rules.studySites, what.site] }));
  if (ask.kind === 'app') {
    const list = yes ? 'approved' : 'refused';
    await changeRules(env, ask.child, now, (rules) => applyEdit(rules, { [list]: [...rules[list], { id: what.id, name: what.name }] }));
  }

  // Shown on the child's own screen, in the family's language.
  const forChild = ask.kind === 'time' ? m.forChildTime(yes, answer)
    : ask.kind === 'site' ? m.forChildSite(yes, what.site)
    : m.forChildApp(yes, what.name);
  await showToChild(env, ask.child, now, forChild);

  const child = await getChild(env, ask.child);
  const outcome = !yes ? m.outcomeNo : ask.kind === 'time' ? m.outcomeMin(answer) : m.outcomeAllow;
  const text = `<b>${escape(child.name)}</b> ${describeAsk(ask, what, lang)}\n\n${yes ? '✅' : '✖️'} ${escape(parentName)}: ${outcome}`;
  await Promise.all(JSON.parse(ask.messages).map(([chat, message]) => editMessage(env, chat, message, text)));
  return text;
}

// ----- PCs and parents -----

export async function createCode(env, kind, chat, now, seconds) {
  const code = newCode(kind === 'pair' ? 8 : 24);
  await run(env.DB, 'INSERT INTO code (code, kind, chat, until) VALUES (?, ?, ?, ?)', code, kind, chat, now + seconds);
  return code;
}
// Codes work once.
export const takeCode = (env, kind, code, now) =>
  one(env.DB, 'DELETE FROM code WHERE code = ? AND kind = ? AND until > ? RETURNING chat', String(code).toUpperCase(), kind, now);

export async function forgetDevice(env, deviceId) {
  const children = 'SELECT id FROM child WHERE device = ?';
  await env.DB.batch([
    ...['usage', 'ask', 'notice', 'undo'].map((table) => env.DB.prepare(`DELETE FROM ${table} WHERE child IN (${children})`).bind(deviceId)),
    env.DB.prepare('DELETE FROM event WHERE device = ?').bind(deviceId),
    env.DB.prepare('DELETE FROM child WHERE device = ?').bind(deviceId),
    env.DB.prepare('DELETE FROM device WHERE id = ?').bind(deviceId),
  ]);
}
