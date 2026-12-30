// The Telegram side: reads what a parent writes or taps, does it, and answers.

import { addTime, answerAsk, changeRules, createCode, editRules, getChild, lockNow, showToChild, undo, unlock } from './actions.js';
import { LANGS, commandList, explain, t } from './i18n.js';
import { applyPlan, plain, understand } from './language.js';
import { dayReport, daysUsed, duration, weekReport } from './report.js';
import { clock, dayOfWeek, formatPeriods, localClock, localDate, planFor } from './rules.js';
import { all, getValue, newSecret, one, run, setValue } from './store.js';
import { call, edit, escape, send } from './telegram.js';

// Commands are short names for sentences, so there is one way of understanding both. English names are
// aliases onto the same Vietnamese sentences, so a parent on either language reaches the same parser.
const COMMANDS = {
  menu: 'trạng thái', them: 'thêm {} phút', khoa: 'khoá máy', mo: 'mở khoá', homnay: 'báo cáo hôm nay', homqua: 'hôm qua', tuan: 'báo cáo tuần',
  lich: 'lịch', web: 'trang quản lý', excel: 'excel', themmay: 'thêm máy', kiemtra: 'kiểm tra máy', hoantac: 'hoàn tác',
  add: 'thêm {} phút', lock: 'khoá máy', unlock: 'mở khoá', today: 'báo cáo hôm nay', yesterday: 'hôm qua', week: 'báo cáo tuần',
  schedule: 'lịch', sheet: 'excel', pair: 'thêm máy', checks: 'kiểm tra máy', undo: 'hoàn tác',
};

export async function handleUpdate(update, env, now, origin) {
  const tap = update.callback_query;
  const message = tap?.message ?? update.message;
  if (message?.chat?.type !== 'private') return;
  const lang = await getValue(env.DB, 'lang') ?? 'vi';
  const parent = await one(env.DB, 'SELECT * FROM parent WHERE chat = ?', message.chat.id);
  if (!parent) return tap || welcome(env, message, now, origin, lang);
  if (await getValue(env.DB, 'origin') !== origin) await setValue(env.DB, 'origin', origin);
  if (tap) return onTap(env, parent, tap, now, origin, lang);
  const answer = await onText(env, parent, message.text?.trim() ?? '', now, origin, lang);
  await send(env, parent.chat, answer.text, answer.buttons);
}

const languageButtons = () => [[{ text: 'Tiếng Việt', callback_data: 'setlang:vi' }, { text: 'English', callback_data: 'setlang:en' }]];
const setMenuButton = (env, chat, origin, lang) =>
  call(env, 'setChatMenuButton', { chat_id: chat, menu_button: { type: 'web_app', text: t(lang).manageButton, web_app: { url: `${origin}/` } } });

// Only the setup link and invitations let someone in. Everyone else learns nothing.
async function welcome(env, message, now, origin, lang) {
  const code = /^\/start (\S+)$/.exec(message.text ?? '')?.[1] ?? '';
  const first = !await one(env.DB, 'SELECT 1 FROM parent') && env.CLAIM && code === env.CLAIM;
  const invited = !first && code && await one(env.DB, `DELETE FROM code WHERE code = ? AND kind = 'invite' AND until > ? RETURNING chat`, code, now);
  if (!first && !invited) return send(env, message.chat.id, t(lang).privateBot);
  const name = [message.from.first_name, message.from.last_name].filter(Boolean).join(' ').slice(0, 40) || t(lang).defaultParentName;
  await run(env.DB, 'INSERT INTO parent (chat, name, added) VALUES (?, ?, ?)', message.chat.id, name, now);
  // The first family picks a language before anything else; invited parents inherit the one already set.
  if (first && !await getValue(env.DB, 'lang')) return send(env, message.chat.id, t(lang).chooseLanguage, languageButtons());
  await setMenuButton(env, message.chat.id, origin, lang);
  if (invited) return send(env, message.chat.id, `${t(lang).hi(escape(name))} ${t(lang).invitedAdded}\n\n${t(lang).help}`);
  const answer = await pairInstructions(env, message.chat.id, now, origin, lang);
  await send(env, message.chat.id, `${t(lang).hi(escape(name))} ${t(lang).pairNext}\n\n${answer.text}`, answer.buttons);
}

async function onText(env, parent, text, now, origin, lang) {
  const command = /^\/(\w+)(?:@\w+)?\s*(.*)$/s.exec(text);
  if (command && ['start', 'trogiup', 'help'].includes(command[1])) return { text: t(lang).help };
  if (command?.[1] === 'lang') return { text: t(lang).chooseLanguage, buttons: languageButtons() };
  if (command && ['moi', 'invite'].includes(command[1])) return invite(env, parent, now, lang);
  const sentence = command ? (COMMANDS[command[1]] ?? '').replace('{}', parseInt(command[2], 10) || 30) : text;

  const children = await all(env.DB, 'SELECT child.id, child.name FROM child ORDER BY id');
  if (!children.length) return pairInstructions(env, parent.chat, now, origin, lang);
  const { child: chosen, rest } = pickChild(children, parent, sentence);
  if (chosen.id !== parent.child) await run(env.DB, 'UPDATE parent SET child = ? WHERE chat = ?', chosen.id, parent.chat);
  const child = await getChild(env, chosen.id);
  try {
    const intent = understand(rest, localDate(now, child.offset));
    return intent ? await perform(env, parent, child, intent, now, origin, lang) : { text: `${t(lang).notUnderstood}\n\n${t(lang).help}` };
  } catch (problem) { return { text: escape(explain(problem, lang)) }; }
}

// A name in the sentence decides. "Mai" is also "tomorrow", so a name counts only as it is written.
function pickChild(children, parent, text) {
  const named = children.find(({ name }) => new RegExp(`(^|[^\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'u').test(text))
    ?? children.find(({ name }) => plain(name) !== 'mai' && ` ${plain(text)} `.includes(` ${plain(name)} `));
  const child = named ?? children.find(({ id }) => id === parent.child) ?? children[0];
  return { child, rest: named ? text.replace(named.name, 'con') : text };
}

async function perform(env, parent, child, intent, now, origin, lang) {
  const m = t(lang);
  const name = `<b>${escape(child.name)}</b>`;
  const change = async (undoId, text) => {
    if (!undoId) return { text: m.noChange(name) };
    const { online } = await getChild(env, child.id);
    return { text: `✅ ${name}: ${text}\n${online ? m.willApplyOnline : m.willApplyOffline}`, buttons: [[{ text: m.undoBtn, callback_data: `undo:${undoId}` }]] };
  };
  const update = async (edit, text) => change(await changeRules(env, child.id, now, edit), text);
  const without = (list, values) => list.filter((item) => !values.some((value) => value.toLowerCase() === item.toLowerCase()));
  const say = { play: m.sayPlay, study: m.sayStudy };

  switch (intent.do) {
    case 'extra': return change(await addTime(env, child.id, now, intent.minutes), m.okExtra(intent.minutes));
    case 'lock': return change(await lockNow(env, child.id, now), m.okLock);
    case 'unlock': return change(await unlock(env, child.id, now), m.okUnlock);
    case 'say':
      await showToChild(env, child.id, now, m.fromParents(intent.text));
      return { text: m.okSay(name, escape(intent.text)) };
    case 'block': return change(await editRules(env, child.id, now, blockEdit(JSON.parse(child.rules), intent.target)), m.okBlock(escape(intent.target.name)));
    case 'unblock': return update((rules) => {
      if (intent.target.site) rules.blockedSites = without(rules.blockedSites, [intent.target.site]);
      rules.blockedApps = without(rules.blockedApps, intent.target.apps);
    }, m.okUnblock(escape(intent.target.name)));
    case 'closeInStudy': return update((rules) => {
      if (intent.target.site) rules.studySites = without(rules.studySites, [intent.target.site]);
      rules.closedApps = [...new Set([...rules.closedApps, ...intent.target.apps])];
    }, m.okCloseInStudy(escape(intent.target.name)));
    case 'allowInStudy': return update((rules) => { rules.studySites = [...new Set([...rules.studySites, intent.target.site])]; }, m.okAllowInStudy(escape(intent.target.site)));
    case 'plan': return update((rules) => applyPlan(rules, intent), m.okPlan(say[intent.kind], intent.when.say, formatPeriods(intent.periods)));
    case 'max': return update((rules) => applyPlan(rules, intent), m.okMax(intent.minutes, intent.when.say));
    case 'holiday': return update((rules) => { rules.dates[intent.when.date] = { ...structuredClone(rules.days[5]), study: [] }; }, m.okHoliday(intent.when.say));
    case 'undo': {
      const last = await one(env.DB, 'SELECT MAX(id) AS id FROM undo WHERE child = ?', child.id);
      return { text: last?.id && await undo(env, last.id) ? m.undone(name) : m.nothingUndo };
    }
    case 'day': return { text: await dayReport(env, child, intent.date, lang) };
    case 'week': return { text: await weekReport(env, child, now, lang) };
    case 'schedule': return { text: describeSchedule(child, now, lang), buttons: [[webButton(origin, m.editSchedBtn, '#schedule')]] };
    case 'checks': return describeChecks(env, child, lang);
    case 'web': return webLink(env, parent, now, origin, lang);
    case 'sheet': return sheetInstructions(env, origin, lang);
    case 'pair': return pairInstructions(env, parent.chat, now, origin, lang);
    default: return statusCard(env, child, now, origin, lang);
  }
}

const blockEdit = (rules, { site, apps }) => ({
  ...(site && { blockedSites: [...rules.blockedSites, site], studySites: rules.studySites.filter((s) => s !== site) }),
  blockedApps: [...rules.blockedApps, ...apps],
});

// ----- Answers -----

const webButton = (origin, text, hash = '') => ({ text, web_app: { url: `${origin}/${hash}` } });
const modes = (m) => ({ study: m.modeStudy, play: m.modePlay, extra: m.modeExtra, locked: m.modeLocked });

export async function statusCard(env, child, now, origin, lang = 'vi') {
  const m = t(lang);
  const state = JSON.parse(child.state);
  const rules = JSON.parse(child.rules);
  const today = localDate(now, child.offset);
  const [[used], others] = await Promise.all([daysUsed(env, child.id, today, today), all(env.DB, 'SELECT id, name FROM child WHERE id <> ? ORDER BY id LIMIT 3', child.id)]);
  const live = child.online && now - (state.at ?? 0) < 120;
  const lines = [`<b>${escape(child.name)}</b>`];
  if (live) {
    lines.push(`${modes(m)[state.mode] ?? ''}${state.left ? m.left(state.left) : ''}`);
    if (state.mode !== 'locked') lines.push(escape([state.app.replace(/ \([^)]*\)$/, ''), state.title].filter(Boolean).join(': ')));
  } else lines.push(child.online ? m.nobody : m.offline(localClock(child.seen, child.offset), localDate(child.seen, child.offset).slice(5).split('-').reverse().join('/')));
  lines.push(m.todayLine(duration(used?.study ?? 0, lang), duration(used?.play ?? 0, lang), planFor(rules, today).max));
  const locked = rules.lockUntil > now;
  return { text: lines.join('\n'), buttons: [
    [15, 30, 60].map((minutes) => ({ text: m.plusMin(minutes), callback_data: `do:${child.id}:add${minutes}` })),
    [locked ? { text: m.unlockBtn, callback_data: `do:${child.id}:unlock` } : { text: m.lockBtn, callback_data: `do:${child.id}:lock` }, { text: m.refreshBtn, callback_data: `do:${child.id}:show` }],
    [webButton(origin, m.manageLink)],
    ...(others.length ? [others.map(({ id, name }) => ({ text: name, callback_data: `do:${id}:show` }))] : []),
  ] };
}

export function describeSchedule(child, now, lang = 'vi') {
  const m = t(lang);
  const days = m.days;
  const rules = JSON.parse(child.rules);
  const text = (day) => m.schedLine(formatPeriods(day.study) || m.schedNone, formatPeriods(day.play) || m.schedNone, day.max);
  const lines = [];
  for (let from = 0; from < 7;) { // equal days in a row become one line
    let to = from;
    while (to < 6 && text(rules.days[to + 1]) === text(rules.days[from])) to++;
    lines.push(`<b>${from === to ? days[from] : m.dayRange(days[from], days[to])}</b>: ${text(rules.days[from])}`);
    from = to + 1;
  }
  const today = localDate(now, child.offset);
  for (const [date, day] of Object.entries(rules.dates).filter(([date]) => date >= today).sort()) lines.push(`<b>${m.schedSpecial(date.slice(8), date.slice(5, 7))}</b>: ${text(day)}`);
  return `${m.schedTitle(escape(child.name))}\n\n${lines.join('\n')}`;
}

async function describeChecks(env, child, lang) {
  const m = t(lang);
  const { checks } = await one(env.DB, 'SELECT checks FROM device WHERE id = ?', child.device);
  const found = JSON.parse(checks);
  return { text: found.length ? `${m.checksFound(escape(child.name))}\n${found.map((check) => `• ${escape(check)}`).join('\n')}` : m.checksNone(escape(child.name)) };
}

async function pairInstructions(env, chat, now, origin, lang) {
  const code = await createCode(env, 'pair', chat, now, 86400);
  return { text: t(lang).pair(origin.replace('https://', ''), code) };
}

async function invite(env, parent, now, lang) {
  const code = await createCode(env, 'invite', parent.chat, now, 86400);
  const { username } = await call(env, 'getMe', {}) ?? {};
  return { text: t(lang).invite(username, code) };
}

async function webLink(env, parent, now, origin, lang) {
  const code = await createCode(env, 'login', parent.chat, now, 600);
  return { text: t(lang).webLink(origin, code), buttons: [[webButton(origin, t(lang).manageLink)]] };
}

export async function sheetFormula(env, origin) {
  let key = await getValue(env.DB, 'csvKey');
  if (!key) await setValue(env.DB, 'csvKey', key = newSecret());
  return `=IMPORTDATA("${origin}/log.csv?key=${key}")`;
}
const sheetInstructions = async (env, origin, lang) => ({
  text: t(lang).sheet(escape(await sheetFormula(env, origin))),
  buttons: [[{ text: t(lang).newKeyBtn, callback_data: 'newkey' }]],
});

// ----- Buttons -----

async function onTap(env, parent, tap, now, origin, lang) {
  const m = t(lang);
  const [action, id, value] = tap.data.split(':');
  const reply = (text) => call(env, 'answerCallbackQuery', { callback_query_id: tap.id, text });
  const replace = ({ text, buttons }) => edit(env, parent.chat, tap.message.message_id, text, buttons);

  if (action === 'setlang') {
    if (!LANGS.includes(id)) return reply('');
    await setValue(env.DB, 'lang', id);
    const chosen = t(id);
    await call(env, 'setMyCommands', { commands: commandList(id) });
    await setMenuButton(env, parent.chat, origin, id);
    await reply(chosen.languageSet);
    const paired = await all(env.DB, 'SELECT 1 FROM child LIMIT 1');
    if (paired.length) return send(env, parent.chat, chosen.help);
    const p = await pairInstructions(env, parent.chat, now, origin, id);
    return send(env, parent.chat, `${chosen.hi(escape(parent.name))} ${chosen.pairNext}\n\n${p.text}`, p.buttons);
  }
  if (action === 'ask') return reply(await answerAsk(env, Number(id), value, parent.name, now, lang) ? m.answered : m.alreadyAnswered);
  if (action === 'undo') {
    const done = await undo(env, Number(id));
    await reply(done ? m.undoneToast : m.newerChange);
    return replace({ text: `${escape(tap.message.text ?? '')}\n\n${done ? m.undoneLine : m.cantUndoLine}` });
  }
  if (action === 'net') {
    const device = await one(env.DB, 'SELECT net FROM device WHERE id = ?', Number(id));
    if (device) {
      const net = JSON.parse(device.net);
      await run(env.DB, 'UPDATE device SET net = ? WHERE id = ?', JSON.stringify({ ...net, trusted: [...new Set([...(net.trusted ?? []), value])] }), Number(id));
    }
    return reply(m.netSaved);
  }
  if (action === 'newkey') {
    await setValue(env.DB, 'csvKey', newSecret());
    await reply(m.keyChanged);
    return replace(await sheetInstructions(env, origin, lang));
  }
  if (action === 'do') {
    const child = await getChild(env, Number(id));
    if (!child) return reply(m.noSuchPc);
    if (value.startsWith('add')) await addTime(env, child.id, now, Number(value.slice(3)));
    if (value === 'lock') await lockNow(env, child.id, now);
    if (value === 'unlock') await unlock(env, child.id, now);
    await run(env.DB, 'UPDATE parent SET child = ? WHERE chat = ?', child.id, parent.chat);
    await reply(value.startsWith('add') ? m.addedMin(value.slice(3)) : value === 'lock' ? m.lockedToast : value === 'unlock' ? m.unlockedToast : '');
    return replace(await statusCard(env, await getChild(env, child.id), now, origin, lang));
  }
  return reply('');
}
