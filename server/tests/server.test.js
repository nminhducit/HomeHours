import assert from 'node:assert/strict';
import test from 'node:test';
import { HOME_NETWORK, startFamily, startServer } from './support.js';

const buttons = (message) => message.reply_markup?.inline_keyboard.flat() ?? [];
const usage = (seq, start, stop, mode = 'play', app = 'Google Chrome (chrome)', title = '', day = '2026-12-28') => ({ sid: 'S-1', seq, day, start, stop, mode, app, title });

test('a stranger learns nothing, and the setup link works for the first parent only', async () => {
  const server = startServer('2026-12-28T17:00');
  assert.match((await server.says('xin chào', 9)).text, /bot riêng của một gia đình/);
  assert.match((await server.says('/start sai-ma', 9)).text, /bot riêng/);
  assert.match((await server.says('/start claim-code', 1)).text, /Chọn ngôn ngữ \/ Choose your language/);
  await server.taps('setlang:vi', 1);
  assert.match(server.telegram.at(-1).text, /kết nối máy của con/i);
  assert.match((await server.says('/start claim-code', 9)).text, /bot riêng/);
  assert.equal((await server.request('/telegram', { body: {}, headers: { 'x-telegram-bot-api-secret-token': 'guess' } })).status, 403);
});

test('the family picks a language at onboarding, and can switch it later', async () => {
  const server = startServer('2026-12-28T17:00');
  assert.match((await server.says('/start claim-code', 1)).text, /Chọn ngôn ngữ \/ Choose your language/);
  await server.taps('setlang:en', 1);
  assert.match(server.telegram.at(-1).text, /Connect your child's PC/);
  assert.ok(server.telegram.some((call) => call.method === 'setMyCommands' && call.commands.some((cmd) => cmd.command === 'add')));
  assert.match((await server.says('/help', 1)).text, /Tap .*Manage/);
  await server.says('/lang', 1);
  await server.taps('setlang:vi', 1);
  assert.match((await server.says('/help', 1)).text, /Bạn cứ nhắn như nói chuyện/);
});

test('the deploy script connects the bot, and nobody else can', async () => {
  const server = startServer('2026-12-28T17:00');
  assert.equal((await server.request('/connect', { headers: { 'x-claim': 'guess' } })).status, 403);
  assert.deepEqual(await (await server.request('/connect', { headers: { 'x-claim': 'claim-code' } })).json(), { bot: 'HomeTestBot', updates: null });
  assert.equal(server.telegram.find((call) => call.method === 'setWebhook').url, 'https://hours.test/telegram');
});

test('a second parent comes in with an invitation, once', async () => {
  const family = await startFamily('2026-12-28T17:00');
  const link = /start=(\w+)/.exec((await family.says('/moi')).text)[1];
  assert.match((await family.says(`/start ${link}`, 2, 'Bố')).text, /đã được thêm/);
  assert.match((await family.says(`/start ${link}`, 3)).text, /bot riêng/);
});

test('a manager can remove only those invited after them, never the first', async () => {
  const family = await startFamily('2026-12-28T17:00');
  const link = /start=(\w+)/.exec((await family.says('/moi')).text)[1];
  await family.says(`/start ${link}`, 2, 'Bố');   // a second, junior manager
  const senior = await family.signIn(1);
  const junior = await family.signIn(2);

  assert.equal((await family.web(junior, 'DELETE', 'parent/1', {})).status, 400, 'the junior cannot remove the first manager');
  assert.equal((await (await family.web(junior, 'GET', 'home')).json()).parents.find((p) => p.chat === 1).canRemove, false);

  assert.equal((await (await family.web(senior, 'GET', 'home')).json()).parents.find((p) => p.chat === 2).canRemove, true);
  assert.equal((await family.web(senior, 'DELETE', 'parent/2', {})).status, 200, 'the senior removes the junior');
  assert.equal((await (await family.web(senior, 'GET', 'home')).json()).parents.length, 1);
});

test('a PC pairs once per code, and needs its own key afterwards', async () => {
  const family = await startFamily('2026-12-28T17:00');
  assert.ok(family.telegram.some((call) => /Đã kết nối máy <b>LAPTOP-AN<\/b> của <b>An<\/b>/.test(call.text)));
  assert.deepEqual(family.rules.approved, [{ id: 'signer:VNG GROUP JSC', name: 'Zalo' }]);
  const again = await family.request('/agent/pair', { body: { code: 'ABCDEFGH', accounts: [{ sid: 'S-2', name: 'X' }] } });
  assert.equal(again.status, 404);
  assert.equal((await family.request('/agent/sync', { headers: { authorization: 'Bearer 1.wrong' }, body: {} })).status, 401);
});

test('the downloaded program carries the address and the code', async () => {
  const family = await startFamily('2026-12-28T17:00');
  const code = /\/s\/(\w{8})/.exec((await family.says('thêm máy')).text)[1];
  const file = Buffer.from(await (await family.request(`/s/${code}/HomeHours.exe`, { method: 'GET' })).arrayBuffer());
  assert.equal(file.subarray(0, 2).toString(), 'MZ');
  assert.ok(file.toString('latin1').endsWith(`\nHomeHours|https://hours.test|${code}`));
});

test('a sentence changes the rules, the PC gets them at its next call, and undo brings them back', async () => {
  const family = await startFamily('2026-12-28T17:00');
  const answer = await family.says('cho An thêm 30 phút nhé');
  assert.match(answer.text, /✅ <b>An<\/b>: thêm 30 phút/);
  await family.sync();
  assert.equal(family.rules.extraUntil, family.now + 1800);
  await family.taps(buttons(answer)[0].callback_data);
  await family.sync();
  assert.equal(family.rules.extraUntil, 0);
});

test('undo refuses when something newer changed', async () => {
  const family = await startFamily('2026-12-28T17:00');
  const first = await family.says('chặn youtube');
  await family.says('chặn tiktok');
  const calls = await family.taps(buttons(first)[0].callback_data);
  assert.match(calls.find((call) => call.method === 'answerCallbackQuery').text, /thay đổi mới hơn/);
  await family.sync();
  assert.deepEqual(family.rules.blockedSites, ['youtube.com', 'tiktok.com']);
  assert.ok(family.rules.blockedApps.includes('TikTok'));
});

test('lock lasts until midnight, and unlocking ends it', async () => {
  const family = await startFamily('2026-12-28T20:00');
  await family.says('khoá máy ngay');
  await family.sync();
  assert.equal(family.rules.lockUntil, family.now + 4 * 3600);
  await family.taps('do:1:unlock');
  await family.sync();
  assert.equal(family.rules.lockUntil, 0);
});

test('the child asks for time: every parent is asked, the first answer counts, the child is told', async () => {
  const family = await startFamily('2026-12-28T18:00');
  const link = /start=(\w+)/.exec((await family.says('/moi')).text)[1];
  await family.says(`/start ${link}`, 2, 'Bố');
  const before = family.telegram.length;
  const ask = { sid: 'S-1', seq: 5, kind: 'time', minutes: 30, reason: 'Con <b>nộp</b> bài' };
  await family.sync({ asks: [ask] });
  await family.sync({ asks: [ask] }); // the answer to the first call was lost, so the PC sends it again
  const questions = family.telegram.slice(before).filter((call) => call.method === 'sendMessage');
  assert.deepEqual(questions.map((call) => call.chat_id), [1, 2]);
  assert.match(questions[0].text, /xin thêm <b>30 phút<\/b>\nLý do: Con &lt;b&gt;nộp/);

  const taps = await family.taps(buttons(questions[0]).find((button) => button.text === 'Cho 15 phút').callback_data, 2);
  assert.equal(taps.filter((call) => call.method === 'editMessageText' && /✅ Bố: cho 15 phút/.test(call.text)).length, 2);
  const late = await family.taps('ask:1:60', 1);
  assert.match(late.find((call) => call.method === 'answerCallbackQuery').text, /Đã có người trả lời/);

  const answer = await family.sync({ session: { sid: 'S-1', mode: 'play' } });
  assert.equal(family.rules.extraUntil, family.now + 900);
  assert.equal(answer.notices[0].text, 'Bố mẹ đã cho thêm 15 phút.');
  assert.equal((await family.sync({ session: { sid: 'S-1', mode: 'play' }, shown: [answer.notices[0].id] })).notices.length, 0);
});

test('the child reads who a message is from', async () => {
  const family = await startFamily('2026-12-28T18:00');
  await family.says('nhắn con: xuống ăn cơm nhé');
  assert.equal((await family.sync({ session: { sid: 'S-1', mode: 'play' } })).notices[0].text, 'Bố mẹ nhắn: xuống ăn cơm nhé');
});

test('an unknown program can be approved or refused with one tap', async () => {
  const family = await startFamily('2026-12-28T18:00');
  await family.sync({ asks: [{ sid: 'S-1', seq: 1, kind: 'app', id: 'signer:Zoom', name: 'Zoom' }, { sid: 'S-1', seq: 2, kind: 'app', id: 'sha256:ab', name: 'game.exe' }] });
  await family.taps('ask:1:yes');
  await family.taps('ask:2:no');
  await family.sync();
  assert.deepEqual([family.rules.approved.at(-1).id, family.rules.refused.at(-1).id], ['signer:Zoom', 'sha256:ab']);
});

test('the log takes each row once, lets the last one grow, and adds up in the report and the spreadsheet', async () => {
  const family = await startFamily('2026-12-28T20:00');
  await family.sync({ usage: [usage(1, '17:00:00', '17:10:00', 'play', 'Roblox (RobloxPlayerBeta)')] });
  await family.sync({ usage: [usage(1, '17:00:00', '17:30:00', 'play', 'Roblox (RobloxPlayerBeta)'), usage(2, '19:00:00', '20:00:00', 'study', 'Google Chrome (chrome)', '=IMPORTXML("bẫy")')] });
  await family.sync({ events: [{ sid: 'S-1', seq: 1, at: family.now, kind: 'closed', what: 'steam' }] });
  assert.match((await family.says('báo cáo hôm nay')).text, /Học 1 giờ 00, chơi 30 phút\. Dùng máy từ 17:00 đến 20:00\.[\s\S]*• Google Chrome: 1 giờ 00\n• Roblox: 30 phút/);

  const formula = /=IMPORTDATA\("https:\/\/hours\.test(.+?)"\)/.exec((await family.says('excel')).text.replaceAll('&amp;', '&').replaceAll('&quot;', '"'))[1];
  const lines = (await (await family.request(formula, { method: 'GET' })).text()).split('\n');
  assert.equal(lines.length, 4);
  assert.equal(lines[1], '2026-12-28,20:00,20:00,0,An,Sự kiện,Đã đóng steam trong giờ học,');
  assert.equal(lines[2], '2026-12-28,19:00:00,20:00:00,60,An,Giờ học,Google Chrome (chrome),"IMPORTXML(""bẫy"")"');
  await family.taps('newkey');
  assert.equal((await family.request(formula, { method: 'GET' })).status, 403);
});

test('serious events reach the phone once in ten minutes, the rest only the log', async () => {
  const family = await startFamily('2026-12-28T18:00');
  const before = family.telegram.length;
  const event = (seq, kind, what) => ({ sid: 'S-1', seq, at: family.now, kind, what });
  await family.sync({ events: [event(1, 'closed', 'steam'), event(2, 'bad_site', 'bet365.com')] });
  await family.sync({ events: [event(2, 'bad_site', 'bet365.com'), event(3, 'bad_site', 'bet365.com')] });
  const alerts = family.telegram.slice(before).map((call) => call.text);
  assert.deepEqual(alerts, ['⚠️ <b>An</b>: Con vừa thử mở trang bị lọc: bet365.com']);
  assert.equal((await family.query('SELECT COUNT(*) AS n FROM event'))[0].n, 3);
});

test('a VPN moves the PC to another country or a data center: it is locked and reported until a parent trusts it', async () => {
  const family = await startFamily('2026-12-28T18:00');
  assert.equal((await family.sync({}, { country: 'VN', asn: 18403, asOrganization: 'FPT Telecom Company' })).netOk, true, 'another home provider is fine');
  assert.equal((await family.sync({}, { country: 'NL', asn: 9009, asOrganization: 'M247 Europe SRL' })).netOk, false);
  assert.equal((await family.sync({}, { country: 'VN', asn: 63949, asOrganization: 'Some Cloud Hosting' })).netOk, false);
  const alert = family.telegram.find((call) => /M247/.test(call.text ?? ''));
  await family.taps(buttons(alert)[0].callback_data);
  assert.equal((await family.sync({}, { country: 'NL', asn: 9009, asOrganization: 'M247 Europe SRL' })).netOk, true);
  assert.equal((await family.sync({}, HOME_NETWORK)).netOk, true);
});

test('silence is reported once, a goodbye is not', async () => {
  const family = await startFamily('2026-12-28T18:00');
  const silent = () => family.telegram.filter((call) => /Mất liên lạc/.test(call.text ?? '')).length;
  await family.sync({ goodbye: 'shutdown' });
  family.pass(600); await family.timer();
  assert.equal(silent(), 0);
  await family.sync();
  family.pass(240); await family.timer();
  assert.equal(silent(), 0);
  family.pass(120); await family.timer(); family.pass(300); await family.timer();
  assert.equal(silent(), 1);
});

test('the week arrives on Sunday evening, once, compared with the week before', async () => {
  const family = await startFamily('2026-12-28T18:00');
  await family.sync({ usage: [usage(1, '17:00:00', '18:00:00', 'play', 'Roblox (r)', '', '2026-12-22'), usage(2, '19:00:00', '21:00:00', 'study', 'Word (w)', '', '2026-12-28'), usage(3, '17:00:00', '17:30:00', 'play', 'Roblox (r)', '', '2026-12-29')],
    events: [{ sid: 'S-1', seq: 9, at: family.now, kind: 'vpn', what: 'WireGuard' }], asks: [{ sid: 'S-1', seq: 1, kind: 'time', minutes: 30 }] });
  await family.taps('ask:1:15');
  const weeks = () => family.telegram.filter((call) => /📊/.test(call.text ?? ''));
  family.goTo('2027-01-03T19:55'); await family.timer();
  assert.equal(weeks().length, 0);
  family.goTo('2027-01-03T20:00'); await family.timer(); family.pass(300); await family.timer();
  assert.equal(weeks().length, 1);
  assert.match(weeks()[0].text, /Tuần 28\/12 đến 03\/01 của An[\s\S]*Học 2 giờ 00\nChơi 30 phút \(ít hơn tuần trước 30 phút\)[\s\S]*T2 🟦{10} 2 giờ 00[\s\S]*Đã ngắt kết nối VPN: WireGuard[\s\S]*xin thêm giờ 1 lần, được cho 1 lần/u);
});

test('a short daily report arrives in the evening, once, and not on an idle day', async () => {
  const family = await startFamily('2026-12-28T18:00');
  await family.sync({ usage: [usage(1, '17:00:00', '18:30:00', 'play', 'Roblox (RobloxPlayerBeta)'), usage(2, '19:00:00', '20:00:00', 'study', 'Word (w)')] });
  const digests = () => family.telegram.filter((call) => /📱/.test(call.text ?? ''));

  family.goTo('2026-12-28T20:30'); await family.timer();
  assert.equal(digests().length, 0, 'not before the evening');

  family.goTo('2026-12-28T21:00'); await family.timer(); family.pass(300); await family.timer();
  assert.equal(digests().length, 1, 'once, not twice');
  assert.match(digests()[0].text, /An.*28\/12[\s\S]*Học 1 giờ 00, chơi 1 giờ 30[\s\S]*Roblox/u);

  family.goTo('2026-12-29T21:00'); await family.timer();
  assert.equal(digests().length, 1, 'no message on a day with no use');
});

test('the web page opens for a parent Telegram vouches for, and for nobody else', async () => {
  const family = await startFamily('2026-12-28T18:00');
  assert.equal((await family.request('/web/enter', { body: { telegram: 'user=%7B%22id%22%3A1%7D&auth_date=1&hash=00' } })).status, 403);
  assert.equal(await family.signIn(77), undefined, 'a real Telegram user who was not invited');
  assert.equal((await family.web('guess', 'GET', 'home')).status, 401);
  const token = await family.signIn(1);
  const home = await (await family.web(token, 'GET', 'home')).json();
  assert.deepEqual([home.children[0].name, home.children[0].state.left, home.devices[0].name], ['An', 40, 'LAPTOP-AN']);

  const link = /#login=(\w+)/.exec((await family.says('trang quản lý')).text)[1];
  assert.ok((await (await family.request('/web/enter', { body: { code: link } })).json()).token);
  assert.equal((await family.request('/web/enter', { body: { code: link } })).status, 403, 'the link works once');
});

test('the web page changes the same rules, and says what is wrong with a bad value', async () => {
  const family = await startFamily('2026-12-28T18:00');
  const token = await family.signIn(1);
  const days = structuredClone(family.rules.days);
  days[0] = { study: [[1200, 1260]], play: [], max: 0 };
  assert.equal((await family.web(token, 'POST', 'child/1/rules', { days, blockedSites: ['https://www.game.vn/'], extraUntil: 9e9 })).status, 200);
  await family.sync();
  assert.deepEqual([family.rules.days[0].study, family.rules.blockedSites, family.rules.extraUntil], [[[1200, 1260]], ['game.vn'], 0]);
  days[0].study = [[1260, 1200]];
  const refused = await family.web(token, 'POST', 'child/1/rules', { days });
  assert.equal(refused.status, 400);
  assert.match((await refused.json()).error, /giờ kết thúc phải sau giờ bắt đầu/);
});

test('an English family reads English, also in an answer given on the web page and when something is wrong', async () => {
  const family = await startFamily('2026-12-28T18:00');
  await family.taps('setlang:en');
  const token = await family.signIn(1);
  const error = async (response) => (await (await response).json()).error;
  await family.sync({ asks: [{ sid: 'S-1', seq: 1, kind: 'time', minutes: 30 }] });
  await family.web(token, 'POST', 'ask/1', { answer: '15' });
  assert.equal((await family.sync({ session: { sid: 'S-1', mode: 'play' } })).notices[0].text, 'Your parents gave you 15 more minutes.');
  assert.match(family.telegram.findLast((call) => call.method === 'editMessageText').text, /is asking for[\s\S]*✅ Mẹ: 15 min/);
  assert.match(await error(family.web(token, 'POST', 'ask/1', { answer: '15' })), /already answered/);
  assert.match(await error(family.web(token, 'POST', 'child/1/rules', { blockedSites: ['facebook'] })), /"facebook" doesn't look like a website/);
  assert.match(await error(family.web('guess', 'GET', 'home')), /signed out/);
  assert.match(await error(family.request('/agent/pair', { body: { code: 'ABCDEFGH', accounts: [{ sid: 'S-2', name: 'X' }] } })), /Send \/pair/);
  assert.match((await family.says('/schedule')).text, /Monday to Friday/);
  assert.match((await family.says('lock now')).text, /In English I only know the commands below[\s\S]*\/lock/);
});

test('with two children a name chooses, and the choice is remembered', async () => {
  const family = await startFamily('2026-12-28T18:00', 'Mai');
  const code = /\/s\/(\w{8})/.exec((await family.says('thêm máy')).text)[1];
  await family.request('/agent/pair', { body: { code, pc: 'PC-2', offset: 420, accounts: [{ sid: 'S-9', name: 'Bình' }] } });
  assert.match((await family.says('cho Bình thêm 15 phút')).text, /<b>Bình<\/b>: thêm 15 phút/);
  assert.match((await family.says('khoá máy')).text, /<b>Bình<\/b>: khoá máy/);
  assert.match((await family.says('mai cho Mai chơi từ 14h đến 16h')).text, /<b>Mai<\/b>: giờ chơi ngày mai là 14:00-16:00/);
});
