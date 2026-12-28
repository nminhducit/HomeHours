import assert from 'node:assert/strict';
import test from 'node:test';
import { explain, t } from '../src/i18n.js';
import { applyPlan, understand } from '../src/language.js';
import { cleanSite, defaultRules, formatPeriods, parsePeriods } from '../src/rules.js';

const MONDAY = '2026-12-28';
const short = (intent) => {
  if (!intent) return 'null';
  const { do: action, ...rest } = intent;
  const detail = rest.minutes ?? rest.target?.name ?? rest.text ?? rest.date ?? '';
  const plan = rest.when && action !== 'max' ? `${rest.kind ?? ''} ${rest.periods ? formatPeriods(rest.periods) : ''} ${rest.when.date ?? rest.when.days.join('')}`.trim() : '';
  return `${action} ${plan || detail}${action === 'max' ? ` ${rest.when.date ?? rest.when.days.join('')}` : ''}`.trim();
};

const SENTENCES = {
  'thêm 30 phút': 'extra 30', 'cho con chơi thêm nửa tiếng': 'extra 30', 'cho thêm 1 tiếng rưỡi nhé': 'extra 90', 'them 1h30': 'extra 90',
  'gia hạn 45p': 'extra 45', 'cho chơi thêm một tiếng': 'extra 60', '+15': 'extra 15', 'mở máy 20 phút': 'extra 20',
  'khoá máy ngay': 'lock', 'khóa máy đi': 'lock', 'tắt máy con đi': 'lock', 'mở khoá': 'unlock', 'mo khoa may': 'unlock',
  'chặn youtube': 'block youtube', 'cấm con vào tiktok': 'block tiktok', 'chặn trang abc.com.vn': 'block abc.com.vn',
  'bỏ chặn youtube': 'unblock youtube', 'cho phép facebook': 'unblock facebook',
  'chặn roblox trong giờ học': 'closeInStudy roblox', 'cho mở youtube trong giờ học': 'allowInStudy youtube', 'thêm trang học toanmath.com': 'allowInStudy toanmath.com',
  'giờ học thứ 2 đến thứ 6 19h-21h': 'plan study 19:00-21:00 01234', 'giờ học t7 cn 8h đến 10h': 'plan study 08:00-10:00 56',
  'giờ chơi cuối tuần 9h-11h30, 14h-17h': 'plan play 09:00-11:30, 14:00-17:00 56', 'mai cho chơi từ 14h đến 17h': 'plan play 14:00-17:00 2026-12-29',
  'hôm nay cho chơi từ 2h chiều tới 5h chiều': 'plan play 14:00-17:00 2026-12-28', 'giờ học mọi ngày 7h tối đến 9h tối': 'plan study 19:00-21:00 0123456',
  'tối đa 90 phút cuối tuần': 'max 90 56', 'giới hạn 1 tiếng mỗi ngày': 'max 60 0123456', 'mai con được nghỉ học': 'holiday 2026-12-29',
  'con đang làm gì đấy': 'status', 'An đâu rồi': 'status', 'báo cáo hôm nay': 'day 2026-12-28', 'hôm qua con xem gì': 'day 2026-12-27', 'báo cáo tuần': 'week',
  'lịch': 'schedule', 'hoàn tác': 'undo', 'gửi excel cho tôi': 'sheet', 'thêm máy': 'pair', 'trang quản lý': 'web', 'kiểm tra máy': 'checks',
  'nhắn con: xuống ăn cơm nhé': 'say xuống ăn cơm nhé', 'Bảo bé là 15 phút nữa tắt máy': 'say 15 phút nữa tắt máy',
  'cảm ơn bạn': 'null', 'trời hôm nay đẹp quá nhỉ': 'null',
};
for (const [sentence, expected] of Object.entries(SENTENCES)) test(`"${sentence}" means ${expected}`, () => assert.equal(short(understand(sentence, MONDAY)), expected));

test('a plan without a day asks which day', () => assert.throws(() => understand('giờ học 19h-21h', MONDAY), /Cho ngày nào/));

test('a plan for one date replaces only that date, and gives all of its hours', () => {
  const rules = defaultRules();
  applyPlan(rules, understand('mai cho chơi từ 14h đến 17h', MONDAY));
  assert.deepEqual(rules.dates['2026-12-29'], { study: [[1140, 1260]], play: [[840, 1020]], max: 180 });
  assert.equal(rules.days[1].max, 60);
});

test('periods are read as people write them, and wrong ones are named', () => {
  assert.equal(formatPeriods(parsePeriods('19:00-21:00, 8h-9h30; 22:00 – 24:00')), '08:00-09:30, 19:00-21:00, 22:00-24:00');
  for (const wrong of ['abc', '19:00', '21:00-19:00', '19:75-20:00', '23:00-25:00']) assert.throws(() => parsePeriods(wrong), undefined, wrong);
});

test('a pasted address becomes the site, and a phrase is refused', () => {
  assert.equal(cleanSite('https://www.OLM.vn/'), 'olm.vn');
  assert.throws(() => cleanSite('phim hay'), (problem) => /"phim hay" không giống địa chỉ/.test(explain(problem, 'vi')) && /"phim hay" doesn't look like/.test(explain(problem, 'en')));
});

test('the bot understands every sentence its help suggests', () => {
  const suggested = [...t('vi').help.matchAll(/<i>(.+?)<\/i>/g)].map(([, sentence]) => sentence);
  assert.ok(suggested.length > 10);
  assert.deepEqual(suggested.filter((sentence) => !understand(sentence, MONDAY)), []);
});

test('both languages have the same texts', () => {
  const shape = (texts) => Object.entries(texts).map(([key, text]) => `${key} ${typeof text === 'object' ? shape(text) : typeof text}`).sort().join(', ');
  assert.equal(shape(t('en')), shape(t('vi')));
});
