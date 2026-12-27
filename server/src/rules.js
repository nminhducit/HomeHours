// The rules of one child: what they look like, where they start, and what a parent may put in them.
// Periods are pairs of minutes of the day. Only this file reads and writes them as text.

const SCHOOL_DAY = { study: [[1140, 1260]], play: [[1020, 1140], [1260, 1290]], max: 60 };
const WEEKEND_DAY = { study: [[480, 600]], play: [[600, 720], [840, 1290]], max: 180 };

const STUDY_SITES = `azota.vn cloud.microsoft code.org duolingo.com geogebra.org google.com hoc10.vn hocmai.vn ioe.vn
  k12online.vn kahoot.it khanacademy.org login.live.com loigiaihay.com microsoftonline.com monkey.edu.vn moon.vn
  nxbgd.vn office.com olm.vn quizizz.com scratch.mit.edu shub.edu.vn teams.microsoft.com tuyensinh247.com
  vietjack.com violympic.vn vnedu.vn w3schools.com wayground.com wikipedia.org zoom.us`.split(/\s+/);

const GAMES = ['cs2', 'Discord', 'dnplayer', 'dota2', 'EpicGamesLauncher', 'FortniteClient-Win64-Shipping', 'Garena',
  'GenshinImpact', 'HD-Player', 'javaw', 'League of Legends', 'LeagueClient', 'LeagueClientUx', 'MEmu',
  'Minecraft.Windows', 'MinecraftLauncher', 'Nox', 'RobloxPlayerBeta', 'steam', 'TikTok', 'TslGame',
  'VALORANT-Win64-Shipping'];

export const DAY_NAMES = ['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'];

export const defaultRules = (approved = []) => ({
  days: Array.from({ length: 7 }, (_, day) => structuredClone(day < 5 ? SCHOOL_DAY : WEEKEND_DAY)), // Monday first
  dates: {}, // 'YYYY-MM-DD' -> a day that replaces the weekday
  studySites: STUDY_SITES,
  blockedSites: [],
  closedApps: GAMES, // closed during study time
  blockedApps: [], // always closed
  approved, // [{id, name}] programs from folders the child can write to
  refused: [], // the same, but the parent said no
  filterWeb: true,
  allowVpn: false,
  extraUntil: 0, // seconds since 1970, as is lockUntil
  lockUntil: 0,
});

const pad = (n) => String(n).padStart(2, '0');
export const clock = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
export const formatPeriods = (periods) => periods.map(([from, to]) => `${clock(from)}-${clock(to)}`).join(', ');

// '19:00-21:00, 8h-9h30' -> [[480, 570], [1140, 1260]]
export function parsePeriods(text) {
  const periods = String(text).split(/[,;\n]/).map((part) => part.trim()).filter(Boolean).map((part) => {
    const match = /^(\d{1,2})\s*[:h]\s*([0-5]\d)?\s*[-–]\s*(\d{1,2})\s*[:h]\s*([0-5]\d)?$/i.exec(part);
    if (!match) throw new Error(`"${part}" chưa đúng, viết như 19:00-21:00`);
    return [match[1] * 60 + Number(match[2] ?? 0), match[3] * 60 + Number(match[4] ?? 0)];
  });
  return checkPeriods(periods);
}

function checkPeriods(periods) {
  if (!Array.isArray(periods) || periods.length > 12) throw new Error('Quá nhiều khung giờ trong một ngày');
  for (const [from, to] of periods) {
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to > 1440 || to <= from) {
      throw new Error(`Khung ${clock(from)}-${clock(to)}: giờ kết thúc phải sau giờ bắt đầu và không quá 24:00`);
    }
  }
  return periods.map(([from, to]) => [from, to]).sort((a, b) => a[0] - b[0]);
}

function checkDay(day) {
  const max = Number(day?.max);
  if (!Number.isInteger(max) || max < 0 || max > 1440) throw new Error('Số phút chơi tối đa phải từ 0 đến 1440');
  return { study: checkPeriods(day.study), play: checkPeriods(day.play), max };
}

// 'https://www.olm.vn/' -> 'olm.vn', which also covers every address below it.
export function cleanSite(text) {
  const site = String(text).trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^(www\.|\*\.)/, '').replace(/\/+$/, '');
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s"<>]*)?$/.test(site) || site.length > 200) throw new Error(`"${text}" không giống địa chỉ trang web, viết như olm.vn`);
  return site;
}
export function cleanApp(text) {
  const name = String(text).trim().replace(/\.exe$/i, '');
  if (!name || name.length > 80 || /[\\/:*?"<>|\n]/.test(name)) throw new Error(`"${text}" không giống tên chương trình`);
  return name;
}

const unique = (list) => [...new Set(list)];
const programs = (list) => list.map(({ id, name }) => ({ id: String(id).slice(0, 200), name: String(name).slice(0, 80) }));

const FIELDS = {
  days: (days) => { if (!Array.isArray(days) || days.length !== 7) throw new Error('Cần đủ 7 ngày'); return days.map(checkDay); },
  dates: (dates) => Object.fromEntries(Object.entries(dates).map(([date, day]) => {
    if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error('Ngày chưa đúng');
    return [date, checkDay(day)];
  })),
  studySites: (list) => unique(list.map(cleanSite)).slice(0, 900), // browsers read at most 1,000 entries
  blockedSites: (list) => unique(list.map(cleanSite)).slice(0, 900),
  closedApps: (list) => unique(list.map(cleanApp)).slice(0, 300),
  blockedApps: (list) => unique(list.map(cleanApp)).slice(0, 300),
  approved: programs,
  refused: programs,
  filterWeb: Boolean,
  allowVpn: Boolean,
};

// Puts the fields of an edit into the rules. Anything unknown is ignored, anything wrong throws a sentence for the parent.
export function applyEdit(rules, edit) {
  for (const [field, check] of Object.entries(FIELDS)) if (edit[field] !== undefined) rules[field] = check(edit[field]);
}

export const dayOfWeek = (date) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
export const planFor = (rules, date) => rules.dates[date] ?? rules.days[dayOfWeek(date)];
export const localDate = (now, offset) => new Date((now + offset * 60) * 1000).toISOString().slice(0, 10);
export const localClock = (now, offset) => new Date((now + offset * 60) * 1000).toISOString().slice(11, 16);
export const shiftDate = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
export const endOfDay = (now, offset) => Date.parse(`${shiftDate(localDate(now, offset), 1)}T00:00:00Z`) / 1000 - offset * 60;
