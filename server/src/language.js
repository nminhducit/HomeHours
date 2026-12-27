// Turns what a parent types into something to do. Works with and without Vietnamese accents.
// Plain rules, no AI: a sentence that changes a child's PC must always mean the same thing.

import { cleanSite, dayOfWeek, parsePeriods, shiftDate } from './rules.js';

export const plain = (text) => text.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

const NUMBERS = [['bon muoi lam', 45], ['ba muoi', 30], ['hai muoi', 20], ['muoi lam', 15], ['muoi', 10], ['mot', 1], ['hai', 2], ['ba', 3], ['bon', 4], ['nam', 5]];
const withDigits = (text) => NUMBERS.reduce((s, [word, n]) => s.replace(new RegExp(`\\b${word}(?= (phut|tieng|gio|p)\\b)`, 'g'), n), text);

// 'nua tieng' -> 30, '1h30' -> 90, '1 tieng ruoi' -> 90
export function findMinutes(text) {
  if (/\bnua (gio|tieng)\b/.test(text)) return 30;
  const hours = /\b(\d{1,2}) ?(?:gio|tieng|h) ?(?:(\d{1,2})(?: ?(?:phut|p))?\b|(ruoi)\b)?/.exec(text);
  if (hours) return hours[1] * 60 + (hours[3] ? 30 : Number(hours[2] ?? 0));
  const minutes = /\b(\d{1,3}) ?(?:phut|p|')/.exec(text);
  return minutes ? Number(minutes[1]) : null;
}

const AFTERNOON = /^(chieu|toi|dem)$/;
const TIME = String.raw`(\d{1,2}) ?(?:h|:|gio)? ?([0-5]\d)?(?: ?(sang|trua|chieu|toi|dem))?`;
const toMinute = (hour, minute, part) => (Number(hour) + (AFTERNOON.test(part) && hour < 12 ? 12 : 0)) * 60 + Number(minute ?? 0);

// '14h den 17h, 8h toi - 9h toi' -> [[840, 1020], [1200, 1260]]
function findPeriods(text) {
  const found = [...text.matchAll(new RegExp(`${TIME} ?(?:-|–|den|toi|->) ?${TIME}(?![\\d])`, 'g'))]
    .map((m) => [toMinute(m[1], m[2], m[3] ?? m[6]), toMinute(m[4], m[5], m[6])]);
  return parsePeriods(found.map(([a, b]) => `${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}-${Math.floor(b / 60)}:${String(b % 60).padStart(2, '0')}`).join(','));
}

const DAY = { 2: 0, hai: 0, 3: 1, ba: 1, 4: 2, tu: 2, 5: 3, nam: 3, 6: 4, sau: 4, 7: 5, bay: 5 };
const DAY_WORD = String.raw`(?:thu |t)(2|3|4|5|6|7|hai|ba|tu|nam|sau|bay)\b`;

// Which days a sentence is about: {date} for one day, {days} for weekdays, or null.
function findDays(text, today) {
  if (/\b(ngay )?mai\b/.test(text)) return { date: shiftDate(today, 1), say: 'ngày mai' };
  if (/\b(hom nay|chieu nay|toi nay|sang nay)\b/.test(text)) return { date: today, say: 'hôm nay' };
  if (/\bcuoi tuan\b/.test(text)) return { days: [5, 6], say: 'cuối tuần' };
  if (/\b(ngay thuong|ngay di hoc|trong tuan)\b/.test(text)) return { days: [0, 1, 2, 3, 4], say: 'thứ hai đến thứ sáu' };
  if (/\b(moi ngay|hang ngay|ca tuan|ngay nao cung)\b/.test(text)) return { days: [0, 1, 2, 3, 4, 5, 6], say: 'mọi ngày' };
  const range = new RegExp(`${DAY_WORD} ?(?:-|den|toi) ?${DAY_WORD}`).exec(text);
  if (range) {
    const [from, to] = [DAY[range[1]], DAY[range[2]]];
    return { days: Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i), say: `thứ ${from + 2} đến thứ ${to + 2}` };
  }
  const days = [...text.matchAll(new RegExp(`\\b${DAY_WORD}`, 'g'))].map((m) => DAY[m[1]]);
  if (/\b(chu nhat|cn)\b/.test(text)) days.push(6);
  return days.length ? { days, say: days.map((d) => (d === 6 ? 'chủ nhật' : `thứ ${d + 2}`)).join(', ') } : null;
}

const KNOWN = {
  youtube: { site: 'youtube.com' }, facebook: { site: 'facebook.com' }, fb: { site: 'facebook.com' }, messenger: { site: 'messenger.com' },
  instagram: { site: 'instagram.com' }, netflix: { site: 'netflix.com' }, twitch: { site: 'twitch.tv' }, shopee: { site: 'shopee.vn' },
  tiktok: { site: 'tiktok.com', apps: ['TikTok'] }, discord: { site: 'discord.com', apps: ['Discord'] }, zalo: { site: 'chat.zalo.me', apps: ['Zalo'] },
  roblox: { site: 'roblox.com', apps: ['RobloxPlayerBeta'] }, minecraft: { site: 'minecraft.net', apps: ['Minecraft.Windows', 'MinecraftLauncher'] },
  'lien minh': { apps: ['LeagueClient', 'LeagueClientUx', 'League of Legends'] }, valorant: { apps: ['VALORANT-Win64-Shipping'] },
  steam: { site: 'steampowered.com', apps: ['steam'] }, 'free fire': { apps: ['HD-Player', 'dnplayer', 'Nox', 'MEmu'] },
};
function findTarget(text) {
  const known = Object.keys(KNOWN).find((name) => new RegExp(`\\b${name}\\b`).test(text));
  if (known) return { name: known, apps: [], ...KNOWN[known] };
  const site = /\b(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(\/\S*)?/.exec(text);
  return site ? { name: cleanSite(site[0]), site: cleanSite(site[0]), apps: [] } : null;
}

// Returns {do, ...} or null when the sentence is not understood. Throws a sentence for the parent when it is almost right.
export function understand(text, today) {
  const said = /^\s*(?:nhắn|nhan|bảo|bao|nói|noi)\s+(?:(?:với|voi|cho)\s+)?(?:con|cháu|chau|em|bé|be)(?!\p{L})\s*(?:là|rằng)?(?!\p{L})\s*[:,]?\s*(.+)$/isu.exec(text);
  if (said) return { do: 'say', text: said[1].trim() };

  const s = withDigits(plain(text));
  const minutes = findMinutes(s);
  const target = findTarget(s);
  const when = findDays(s, today);

  if (/\bhoan tac\b/.test(s)) return { do: 'undo' };
  if (/\b(them may|cai may|ket noi may)\b/.test(s)) return { do: 'pair' };
  if (/\b(excel|bang tinh|google sheet)/.test(s)) return { do: 'sheet' };
  if (/\b(trang quan ly|bang dieu khien|mo web)\b/.test(s)) return { do: 'web' };
  if (/\b(kiem tra may|an toan khong|lo hong)\b/.test(s)) return { do: 'checks' };

  if (target && /\b(bo chan|go chan|mo chan|thoi chan)\b/.test(s)) return { do: 'unblock', target };
  if (target && /\b(gio hoc|luc hoc|khi hoc)\b/.test(s) && /\b(chan|cam|dong)\b/.test(s)) return { do: 'closeInStudy', target };
  if (target?.site && /\b(gio hoc|luc hoc|khi hoc|de hoc|trang hoc)\b/.test(s) && /\b(cho|mo|them)\b/.test(s)) return { do: 'allowInStudy', target };
  if (target && /\b(chan|cam)\b/.test(s)) return { do: 'block', target };
  if (target && /\b(mo|cho phep|cho vao|cho xem|cho choi)\b/.test(s) && minutes === null) return { do: 'unblock', target };

  const kind = /\bgio hoc\b/.test(s) || /\bhoc tu\b/.test(s) ? 'study' : /\b(gio choi|cho choi|duoc choi|choi tu|cho dung|dung may tu)\b/.test(s) ? 'play' : null;
  if (kind && /\d ?(h|:|gio)?.*(-|–|den|toi|->).*\d/.test(s.replace(new RegExp(DAY_WORD, 'g'), ''))) {
    const periods = findPeriods(s.replace(new RegExp(`${DAY_WORD}( ?(?:-|den|toi) ?${DAY_WORD})?`, 'g'), ' '));
    if (!when) throw new Error('Cho ngày nào? Ví dụ: "giờ học thứ 2 đến thứ 6 19h-21h" hoặc "mai cho chơi từ 14h đến 17h".');
    if (periods.length) return { do: 'plan', kind, periods, when };
  }
  if (/\b(toi da|gioi han)\b/.test(s) && minutes !== null) return { do: 'max', minutes, when: when ?? { days: [0, 1, 2, 3, 4, 5, 6], say: 'mọi ngày' } };
  if (when?.date && /\b(nghi hoc|nghi le|cho nghi|khong phai hoc|duoc nghi)\b/.test(s)) return { do: 'holiday', when };

  if (/\bmo (khoa|may)\b|\bcho dung lai\b/.test(s)) return minutes ? { do: 'extra', minutes } : { do: 'unlock' };
  if (/\b(them|gia han|cho (con )?(choi|dung))\b/.test(s) && minutes) return { do: 'extra', minutes: Math.min(minutes, 600) };
  if (/^\+? ?\d{1,3}( ?(phut|p))?$/.test(s)) return { do: 'extra', minutes: Math.min(parseInt(s.replace(/\D/g, ''), 10), 600) };
  if (/\b(khoa|tat may|nghi ngay|dung lai)\b/.test(s)) return { do: 'lock' };

  if (/\b(tuan nay|bao cao tuan|ca tuan|tuan)\b/.test(s)) return { do: 'week' };
  const asks = /\b(bao cao|da lam gi|xem gi|choi gi|hoc gi|dung bao lau)\b/.test(s);
  if (asks && /\bhom qua\b/.test(s) || /^hom qua.{0,12}$/.test(s)) return { do: 'day', date: shiftDate(today, -1) };
  if (asks || /^hom nay.{0,12}$/.test(s)) return { do: 'day', date: today };
  if (/\b(lich|thoi khoa bieu)\b/.test(s)) return { do: 'schedule' };
  if (/\b(dang lam gi|dang choi|dang hoc|the nao|o dau|trang thai|con bao nhieu|dau roi|online)\b/.test(s)) return { do: 'status' };
  return null;
}

// Writes a plan or a maximum into the rules, for weekdays or for one date.
export function applyPlan(rules, { when, kind, periods, minutes }) {
  const change = (day) => { if (periods) day[kind] = periods; if (minutes !== undefined) day.max = minutes; return day; };
  if (when.date) {
    const day = change(structuredClone(rules.dates[when.date] ?? rules.days[dayOfWeek(when.date)]));
    // One day of play "from two to five" means those three hours, whatever the usual maximum is.
    if (kind === 'play' && minutes === undefined) day.max = Math.max(day.max, periods.reduce((sum, [from, to]) => sum + to - from, 0));
    rules.dates[when.date] = day;
  } else for (const index of when.days) change(rules.days[index]);
}
