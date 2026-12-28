// The parents' page. No framework: h() builds elements, and text from a PC only ever becomes text, never HTML.

const $ = (id) => document.getElementById(id);
function h(tag, props = {}, ...children) {
  const element = tag === 'svg' || tag === 'path' ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false || value === null) continue;
    if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
    else if (key === 'at') Object.assign(element.style, value); // positions of ribbon parts
    else element.setAttribute(key === 'cls' ? 'class' : key, value === true ? '' : value);
  }
  element.append(...children.flat(9).filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

// Every display string, in Vietnamese and English. The family picks one at Telegram onboarding (stored
// server-side in kv under 'lang'); /web/home sends it here. Values are plain strings or (...args) => string.
const TEXT = {
  vi: {
    days: ['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'],
    shortDays: ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'],
    tabs: { today: 'Hôm nay', schedule: 'Lịch', sites: 'Web, ứng dụng', report: 'Báo cáo', settings: 'Cài đặt' },
    mins: (m) => `${m} phút`,
    hrs: (hh, mm) => `${hh} giờ ${mm}`,
    pickChild: 'Chọn con',
    sections: 'Các mục',
    // today
    studyTime: 'Giờ học',
    playTime: 'Giờ chơi',
    none: 'không có',
    notUsed: 'không dùng',
    tipUse: (study, play) => `Học ${study}, chơi ${play}`,
    modes: { study: 'Đang trong giờ học', play: 'Đang trong giờ chơi', extra: 'Đang dùng giờ được cho thêm', locked: 'Máy đang khoá' },
    usingPc: 'Đang dùng máy',
    left: (n) => `, còn ${n} phút`,
    nobody: 'Không ai dùng máy',
    pcOff: (pc, clk, date) => `${pc} đang tắt, thấy lần cuối ${clk} ngày ${date}`,
    planVsUsed: 'Nhạt là lịch, đậm là đã dùng',
    todayUsage: (study, play, max) => `Học ${study}, chơi ${play}. Hôm nay chơi tối đa ${max} phút.`,
    giveMore: 'Cho thêm giờ',
    plusMin: (m) => `+${m} phút`,
    gaveMin: (m) => `Đã cho thêm ${m} phút`,
    unlock: 'Mở khoá',
    unlocked: 'Đã mở khoá',
    lockNow: 'Khoá máy ngay',
    locked: 'Đã khoá tới hết hôm nay',
    sayChild: 'Nhắn con',
    justHappened: 'Vừa xảy ra',
    noActivity: 'Chưa có hoạt động nào.',
    give: (n) => `Cho ${n} phút`,
    allow: 'Cho phép',
    no: 'Không',
    answered: 'Đã trả lời con',
    sayPlaceholder: 'Xuống ăn cơm nhé',
    sayTitle: (name) => `Nhắn ${name}`,
    sayLabel: 'Hiện trên màn hình của con. Máy đang tắt thì hiện khi con mở máy.',
    send: 'Gửi',
    sent: 'Đã gửi',
    cancel: 'Thôi',
    restored: 'Đã trả lại như trước',
    saved: 'Đã lưu',
    savedSoon: (text) => `${text}. Máy con nhận trong khoảng 15 giây.`,
    undo: 'Hoàn tác',
    // schedule
    weekly: 'Hằng tuần',
    weeklyNote: 'Giờ học chỉ mở được trang học và không trừ vào phút chơi. Ngoài giờ học và giờ chơi thì máy khoá. Bấm vào một ngày để sửa.',
    special: 'Riêng một ngày',
    specialNote: 'Nghỉ lễ, ngày thi, đi chơi. Thay cho lịch hằng tuần của ngày đó.',
    dateLabel: 'Ngày',
    addSpecial: 'Đặt lịch riêng',
    dayAria: (title, study, play, max) => `${title}: học ${study}, chơi ${play}, tối đa ${max} phút. Bấm để sửa.`,
    maxMin: (max) => `${max} phút`,
    kindLabel: 'Loại giờ',
    fromLabel: 'Từ',
    toLabel: 'Đến',
    removePeriod: 'Xoá khung giờ này',
    addPeriod: 'Thêm khung giờ',
    maxPerDay: 'Chơi tối đa trong ngày (phút) ',
    applyTo: 'Áp dụng cho',
    dropSpecial: 'Đã bỏ lịch riêng',
    dropSpecialBtn: 'Bỏ lịch riêng của ngày này',
    saveBtn: 'Lưu',
    periodOrder: (from, to) => `Khung ${from}-${to}: giờ kết thúc phải sau giờ bắt đầu`,
    pickDay: 'Chọn ít nhất một ngày',
    // sites
    removeItem: (x) => `Bỏ ${x}`,
    removedItem: (x) => `Đã bỏ ${x}`,
    addedItem: (x) => `Đã thêm ${x}`,
    add: 'Thêm',
    allowedProg: (name) => `Đã cho phép ${name}`,
    blockedProg: (name) => `Đã chặn ${name}`,
    studySitesTitle: 'Trang mở được trong giờ học',
    studySitesNote: 'Mọi trang khác bị chặn trong giờ học.',
    blockedSitesTitle: 'Trang luôn chặn',
    blockedSitesNote: 'Thêm vào phần đã lọc sẵn: người lớn, cờ bạc, lừa đảo, trang vượt tường lửa.',
    closedAppsTitle: 'Ứng dụng đóng trong giờ học',
    closedAppsNote: 'Tên chương trình nằm trong ngoặc ở phần Báo cáo.',
    blockedAppsTitle: 'Ứng dụng luôn đóng',
    blockedAppsNote: 'Đóng cả trong giờ chơi.',
    selfInstalled: 'Phần mềm con tự chép vào máy',
    selfInstalledNote: 'Phần mềm chưa có ở đây sẽ bị đóng, và bạn nhận tin hỏi có cho phép không.',
    allowedH: 'Được phép',
    blockBtn: 'Chặn',
    noneYet: 'Chưa có.',
    refusedH: 'Không cho dùng',
    allowBtn: 'Cho phép',
    guards: 'Lớp bảo vệ',
    filterWebT: 'Lọc trang người lớn, cờ bạc, lừa đảo',
    filterWebN: 'Chỉ tắt khi có mạng mà không mở được trang nào: một số mạng chặn bộ lọc này.',
    allowVpnT: 'Cho phép dùng VPN',
    allowVpnN: 'Bật khi trường học hoặc công việc cần. Con sẽ có đường lách bộ lọc.',
    // report
    weekRange: (a, b) => `Tuần ${a} đến ${b}`,
    prevWeek: 'Tuần trước',
    nextWeek: 'Tuần sau',
    studyPlay: (study, play) => `Học ${study}, chơi ${play}.`,
    dayUsage: (study, play, from, to) => `Học ${study}, chơi ${play}. Dùng máy từ ${from} đến ${to}.`,
    hApps: 'Ứng dụng',
    hPages: 'Trang web',
    notUsedDay: 'Ngày này con không mở máy.',
    timelineH: 'Diễn biến',
    timelineNote: 'Bỏ các đoạn dưới 1 phút.',
    thTime: 'Lúc',
    thApp: 'Ứng dụng',
    thPage: 'Trang hoặc ghi chú',
    // settings
    copied: 'Đã sao chép',
    copyHint: 'Bấm giữ để chọn rồi sao chép',
    sheetTitle: 'Nhật ký trên bảng tính online',
    sheetNote: 'Tạo một bảng Google Sheets mới, dán công thức này vào ô A1 rồi bấm Cho phép truy cập. Bảng tự cập nhật khoảng một giờ một lần.',
    copyFormula: 'Sao chép công thức',
    openSheets: 'Mở Google Sheets',
    downloadExcel: 'Tải file Excel',
    deviceOn: 'Đang bật',
    deviceOff: 'Đang tắt',
    deviceVer: (state, ver) => `${state}, bản ${ver}`,
    net: (org) => `Mạng: ${org}`,
    netUnknown: 'chưa rõ',
    checksH: 'Nên sửa trên máy này',
    noWeak: 'Không thấy điểm yếu nào.',
    renamed: 'Đã đổi tên',
    childName: 'Tên con',
    rename: 'Đổi tên',
    removeKey: 'Mã gỡ cài đặt: ',
    forgetTitle: (name) => `Bỏ ${name}?`,
    forgetBody: (key) => `Nhật ký và luật của máy này trên máy chủ sẽ bị xoá, không lấy lại được. HomeHours trên máy đó vẫn chạy theo luật cuối cùng cho tới khi bạn gỡ nó bằng mã ${key}. Ghi lại mã này trước, xoá xong trang này không còn hiện nữa.`,
    delete: 'Xoá',
    forgetBtn: 'Bỏ máy này',
    addDevice: 'Thêm máy',
    addDeviceNote: 'Lấy địa chỉ, mở trên máy của con, rồi chạy file tải về. Nhật ký nằm trên Cloudflare của chính gia đình bạn, người làm ra HomeHours không đọc được.',
    getAddress: 'Lấy địa chỉ cài đặt',
    managers: 'Người quản lý',
    removeParent: 'Gỡ',
    inviteNote: 'Để mời thêm người, gõ /moi trong Telegram.',
    // empty / closed / offline
    noNetwork: 'Không kết nối được. Kiểm tra mạng rồi thử lại nhé.',
    noDevices: 'Chưa có máy nào',
    noDevicesBody: 'Mở tab Cài đặt để lấy địa chỉ, rồi mở nó trên máy của con.',
    reopenTitle: 'Mở lại từ Telegram',
    reopenBody: 'Vào bot, bấm nút Quản lý. Trên máy tính thì gõ /web để lấy liên kết.',
  },
  en: {
    days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    shortDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    tabs: { today: 'Today', schedule: 'Schedule', sites: 'Web & apps', report: 'Report', settings: 'Settings' },
    mins: (m) => `${m} min`,
    hrs: (hh, mm) => `${hh}h ${mm}`,
    pickChild: 'Choose child',
    sections: 'Sections',
    // today
    studyTime: 'Study time',
    playTime: 'Play time',
    none: 'none',
    notUsed: 'not used',
    tipUse: (study, play) => `Study ${study}, play ${play}`,
    modes: { study: 'In study time', play: 'In play time', extra: 'Using bonus time', locked: 'PC is locked' },
    usingPc: 'Using the PC',
    left: (n) => `, ${n} min left`,
    nobody: 'Nobody using the PC',
    pcOff: (pc, clk, date) => `${pc} is off, last seen ${clk} on ${date}`,
    planVsUsed: 'Faint: schedule. Solid: actual use.',
    todayUsage: (study, play, max) => `Study ${study}, play ${play}. Today's play cap is ${max} min.`,
    giveMore: 'Give more time',
    plusMin: (m) => `+${m} min`,
    gaveMin: (m) => `Added ${m} min`,
    unlock: 'Unlock',
    unlocked: 'Unlocked',
    lockNow: 'Lock the PC now',
    locked: 'Locked until end of day',
    sayChild: 'Message your child',
    justHappened: 'Recent activity',
    noActivity: 'No activity yet.',
    give: (n) => `Give ${n} min`,
    allow: 'Allow',
    no: 'No',
    answered: 'Answered',
    sayPlaceholder: 'Come down for dinner',
    sayTitle: (name) => `Message ${name}`,
    sayLabel: "Shows on your child's screen. If the PC is off, it shows when your child signs in.",
    send: 'Send',
    sent: 'Sent',
    cancel: 'Cancel',
    restored: 'Undone',
    saved: 'Saved',
    savedSoon: (text) => `${text}. The PC applies it within about 15 seconds.`,
    undo: 'Undo',
    // schedule
    weekly: 'Weekly',
    weeklyNote: 'Study time only opens study sites and does not count against play minutes. Outside study and play time the PC is locked. Tap a day to edit.',
    special: 'One-off day',
    specialNote: "Holidays, exam days, trips. Replaces that day's weekly schedule.",
    dateLabel: 'Date',
    addSpecial: 'Set a one-off',
    dayAria: (title, study, play, max) => `${title}: study ${study}, play ${play}, up to ${max} min. Tap to edit.`,
    maxMin: (max) => `${max} min`,
    kindLabel: 'Time type',
    fromLabel: 'From',
    toLabel: 'To',
    removePeriod: 'Remove this time window',
    addPeriod: 'Add a time window',
    maxPerDay: 'Max play per day (min) ',
    applyTo: 'Apply to',
    dropSpecial: 'Removed the one-off',
    dropSpecialBtn: "Remove this day's one-off",
    saveBtn: 'Save',
    periodOrder: (from, to) => `Window ${from}-${to}: the end time must be after the start.`,
    pickDay: 'Pick at least one day',
    // sites
    removeItem: (x) => `Remove ${x}`,
    removedItem: (x) => `Removed ${x}`,
    addedItem: (x) => `Added ${x}`,
    add: 'Add',
    allowedProg: (name) => `Allowed ${name}`,
    blockedProg: (name) => `Blocked ${name}`,
    studySitesTitle: 'Sites open during study time',
    studySitesNote: 'Every other site is blocked during study time.',
    blockedSitesTitle: 'Always-blocked sites',
    blockedSitesNote: 'Added on top of the built-in filter: adult, gambling, scam and firewall-bypass sites.',
    closedAppsTitle: 'Apps closed during study time',
    closedAppsNote: 'The program name is shown in parentheses in the Report.',
    blockedAppsTitle: 'Always-closed apps',
    blockedAppsNote: 'Closed during play time too.',
    selfInstalled: 'Software your child copies onto the PC',
    selfInstalledNote: 'Software not listed here gets closed, and you get a message asking whether to allow it.',
    allowedH: 'Allowed',
    blockBtn: 'Block',
    noneYet: 'None yet.',
    refusedH: 'Not allowed',
    allowBtn: 'Allow',
    guards: 'Protection layers',
    filterWebT: 'Filter adult, gambling and scam sites',
    filterWebN: 'Only turn it off when the PC is online but no site opens: some networks block this filter.',
    allowVpnT: 'Allow VPN use',
    allowVpnN: 'Turn on when school or work needs it. Your child will have a way around the filter.',
    // report
    weekRange: (a, b) => `Week ${a} to ${b}`,
    prevWeek: 'Previous week',
    nextWeek: 'Next week',
    studyPlay: (study, play) => `Study ${study}, play ${play}.`,
    dayUsage: (study, play, from, to) => `Study ${study}, play ${play}. Used the PC from ${from} to ${to}.`,
    hApps: 'Apps',
    hPages: 'Web pages',
    notUsedDay: 'No PC use that day.',
    timelineH: 'Timeline',
    timelineNote: 'Segments under 1 minute are left out.',
    thTime: 'Time',
    thApp: 'App',
    thPage: 'Page or note',
    // settings
    copied: 'Copied',
    copyHint: 'Press and hold to select, then copy',
    sheetTitle: 'Log on an online spreadsheet',
    sheetNote: 'Create a new Google Sheet, paste this formula into cell A1, then click Allow access. The sheet refreshes about once an hour.',
    copyFormula: 'Copy formula',
    openSheets: 'Open Google Sheets',
    downloadExcel: 'Download Excel file',
    deviceOn: 'On',
    deviceOff: 'Off',
    deviceVer: (state, ver) => `${state}, version ${ver}`,
    net: (org) => `Network: ${org}`,
    netUnknown: 'unknown',
    checksH: 'Worth fixing on this PC',
    noWeak: 'No weak spots found.',
    renamed: 'Renamed',
    childName: "Child's name",
    rename: 'Rename',
    removeKey: 'Uninstall key: ',
    forgetTitle: (name) => `Remove ${name}?`,
    forgetBody: (key) => `This PC's log and rules on the server will be deleted and can't be recovered. HomeHours on that PC keeps running on its last rules until you uninstall it with the key ${key}. Write the key down first: this page won't show it afterwards.`,
    delete: 'Delete',
    forgetBtn: 'Remove this PC',
    addDevice: 'Add a PC',
    addDeviceNote: "Get the address, open it on your child's PC, then run the downloaded file. The logs stay on your own family's Cloudflare, where the makers of HomeHours can't read them.",
    getAddress: 'Get the install address',
    managers: 'Managers',
    removeParent: 'Remove',
    inviteNote: 'To add another manager, type /invite in Telegram.',
    // empty / closed / offline
    noNetwork: "Couldn't connect. Check your internet and try again.",
    noDevices: 'No PCs yet',
    noDevicesBody: "Open the Settings tab to get the address, then open it on your child's PC.",
    reopenTitle: 'Reopen from Telegram',
    reopenBody: 'Open the bot and tap the Manage button. On a computer, type /web to get a link.',
  },
};

let lang = localStorage.lang || 'vi';
let m = TEXT[lang] || TEXT.vi;

// Tab icons never change with language; titles come from m.tabs.
const TAB_ICONS = {
  today: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',
  schedule: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  sites: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c3.5 4 3.5 14 0 18M12 3c-3.5 4-3.5 14 0 18',
  report: 'M5 20v-9M12 20V4M19 20v-6',
  settings: 'M4 7h9M18 7h2M4 17h2M11 17h9M15.5 4.500v5M8.500 14.500v5',
};

const pad = (n) => String(n).padStart(2, '0');
const clock = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
const minuteOf = (text) => text.slice(0, 2) * 60 + Number(text.slice(3, 5));
const duration = (seconds) => { const mins = Math.round(seconds / 60); return mins < 60 ? m.mins(mins) : m.hrs(Math.floor(mins / 60), pad(mins % 60)); };
const weekday = (date) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
const shift = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
const shortDate = (date) => `${date.slice(8)}/${date.slice(5, 7)}`;
const appName = (app) => app.replace(/ \([^)]*\)$/, '');
const planFor = (rules, date) => rules.dates[date] ?? rules.days[weekday(date)];

let token = localStorage.token, home = null, childId = Number(localStorage.child) || 0, tab = 'today', reportDay = null;
const child = () => home.children.find(({ id }) => id === childId) ?? home.children[0];

// ----- Server -----

async function ask(method, path, body) {
  const response = await fetch(`/web/${path}`, { method, headers: { authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) })
    .catch(() => { throw new Error(m.noNetwork); }); // the browser's own words are "Failed to fetch"
  const answer = await response.json();
  if (response.status === 401) { localStorage.removeItem('token'); closed(); }
  if (!response.ok) throw new Error(answer.error);
  return answer;
}
// Does something, says so, and offers to take it back.
async function act(path, body, text) {
  try {
    const { undo } = await ask('POST', path, body ?? {});
    await refresh();
    toast(text, undo && (() => act(`undo/${undo}`, {}, m.restored)));
    return true;
  } catch (problem) { toast(problem.message); return false; }
}
const save = (edit, text = m.saved) => act(`child/${child().id}/rules`, edit, m.savedSoon(text));

async function refresh() {
  home = await ask('GET', 'home');
  if (home.lang && TEXT[home.lang]) { lang = localStorage.lang = home.lang; m = TEXT[lang]; }
  await draw();
}

let toastTimer;
function toast(text, undo) {
  clearTimeout(toastTimer);
  $('toast').replaceChildren(text, ...(undo ? [h('button', { onclick: undo }, m.undo)] : []));
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, undo ? 8000 : 4000);
}

// ----- Shared pieces -----

const card = (...children) => h('section', { cls: 'card' }, ...children);
const legend = () => h('div', { cls: 'legend' }, h('span', {}, h('b', { cls: 'study' }), m.studyTime), h('span', {}, h('b', { cls: 'play' }), m.playTime));

function ribbon(plan, used, here) {
  const part = (kind, cls) => ([from, to]) => h('i', { cls: `${kind} ${cls}`, at: { left: `${from / 14.4}%`, width: `${Math.max((to - from) / 14.4, 0.25)}%` } });
  return h('div', { cls: `ribbon ${used ? 'both' : ''}`, 'aria-hidden': 'true' },
    plan && [plan.play.map(part('play', 'plan')), plan.study.map(part('study', 'plan'))],
    used?.map((row) => part(row.mode === 'study' ? 'study' : 'play', 'used')([minuteOf(row.start), minuteOf(row.stop)])),
    here !== undefined && h('i', { cls: 'here', at: { left: `${here / 14.4}%` } }));
}
const hours = () => h('div', { cls: 'hours', 'aria-hidden': 'true' }, ['0', '6', '12', '18', '24'].map((hour) => h('span', {}, hour)));
const periods = (list) => list.map(([from, to]) => `${clock(from)}-${clock(to)}`).join(', ') || m.none;

function bars(uses, { name = (use) => use.label, tip = name, press, pressed } = {}) {
  const longest = Math.max(1, ...uses.map((use) => use.study + use.play));
  return uses.map((use) => h(press ? 'button' : 'div', {
    cls: 'bar', 'data-tip': `${tip(use)}\n${m.tipUse(duration(use.study), duration(use.play))}`, tabindex: press ? undefined : 0,
    onclick: press && (() => press(use)), 'aria-pressed': press && String(pressed(use)),
  }, h('span', { cls: 'name' }, name(use)), h('span', { cls: 'track' },
    use.study > 0 && h('i', { cls: 'study', at: { width: `${(use.study / longest) * 62}%` } }), use.play > 0 && h('i', { cls: 'play', at: { width: `${(use.play / longest) * 62}%` } }),
    h('span', {}, use.study + use.play ? duration(use.study + use.play) : m.notUsed))));
}

// ----- Today -----

async function today() {
  const c = child(), plan = planFor(c.rules, c.today), live = Boolean(c.online) && home.now - (c.state.at ?? 0) < 120;
  const { timeline } = await ask('GET', `child/${c.id}/report?day=${c.today}`);
  const local = (home.now + c.offset * 60) % 86400 / 60, locked = c.rules.lockUntil > home.now;
  const seen = new Date((c.seen + c.offset * 60) * 1000).toISOString();
  return [
    home.asks.map((question) => h('section', { cls: 'card ask' },
      h('p', {}, h('b', {}, home.children.find(({ id }) => id === question.child)?.name), ` ${question.text}`),
      h('div', { cls: 'row' }, (question.kind === 'time' ? [['15', m.give(15)], ['30', m.mins(30)], ['60', m.mins(60)]] : [['yes', m.allow]]).map(([answer, text], i) =>
        h('button', { cls: i ? '' : 'main', onclick: () => act(`ask/${question.id}`, { answer }, m.answered) }, text)),
      h('button', { onclick: () => act(`ask/${question.id}`, { answer: 'no' }, m.answered) }, m.no)))),
    card(
      h('div', {},
        h('p', { cls: 'quiet small' }, h('span', { cls: `dot ${c.online ? 'on' : ''}` }), c.online ? c.pc : m.pcOff(c.pc, seen.slice(11, 16), shortDate(seen.slice(0, 10)))),
        h('p', { cls: 'now' }, live ? `${m.modes[c.state.mode] ?? m.usingPc}${c.state.left ? m.left(c.state.left) : ''}` : m.nobody),
        live && c.state.mode !== 'locked' && h('p', {}, [appName(c.state.app), c.state.title].filter(Boolean).join(': '))),
      h('div', {}, ribbon(plan, timeline.filter((row) => row.mode !== 'event'), local), hours()),
      h('div', { cls: 'row' }, legend(), h('span', { cls: 'small quiet' }, m.planVsUsed)),
      h('p', {}, m.todayUsage(duration(c.used.study), duration(c.used.play), plan.max))),
    card(
      h('h2', {}, m.giveMore),
      h('div', { cls: 'quick' }, [15, 30, 60].map((minutes) => h('button', { cls: 'tonal', onclick: () => act(`child/${c.id}/extra`, { minutes }, m.gaveMin(minutes)) }, m.plusMin(minutes)))),
      h('div', { cls: 'row' },
        locked ? h('button', { cls: 'main', onclick: () => act(`child/${c.id}/unlock`, {}, m.unlocked) }, m.unlock) : h('button', { cls: 'danger', onclick: () => act(`child/${c.id}/lock`, {}, m.locked) }, m.lockNow),
        h('button', { onclick: sayDialog }, m.sayChild))),
    card(h('h2', {}, m.justHappened), eventList(home.events.filter((event) => !event.child || event.child === c.id).slice(0, 10))),
  ];
}
const eventList = (events) => events.length
  ? h('ul', { cls: 'events' }, events.map((event) => h('li', {}, h('span', { cls: 'quiet' }, `${shortDate(event.day)} ${event.time.slice(0, 5)}`), h('span', {}, event.text))))
  : h('p', { cls: 'quiet' }, m.noActivity);

function sayDialog() {
  const c = child(), text = h('input', { name: 'text', required: true, maxlength: 300, placeholder: m.sayPlaceholder });
  open(m.sayTitle(c.name), [h('label', {}, m.sayLabel, text)], m.send, async () => act(`child/${c.id}/say`, { text: text.value }, m.sent));
}

// A dialog with a form. submit returns true when it may close.
function open(title, content, action, submit) {
  const problem = h('p', { cls: 'problem', role: 'alert' });
  $('dialog').replaceChildren(h('form', { onsubmit: async (event) => {
    event.preventDefault();
    try { if (await submit()) $('dialog').close(); } catch (error) { problem.textContent = error.message; }
  } }, h('h2', {}, title), content, problem, h('div', { cls: 'row' }, h('button', { cls: 'main' }, action), h('button', { type: 'button', onclick: () => $('dialog').close() }, m.cancel))));
  $('dialog').showModal();
}

// ----- Schedule -----

function schedule() {
  const { rules, today: now } = child();
  const line = (title, day, press) => h('button', { cls: 'day', onclick: press, 'aria-label': m.dayAria(title, periods(day.study), periods(day.play), day.max) },
    h('span', {}, title), ribbon(day), h('span', { cls: 'quiet small' }, m.maxMin(day.max)));
  const dates = Object.keys(rules.dates).filter((date) => date >= now).sort();
  return [
    card(h('div', { cls: 'split' }, h('h2', {}, m.weekly), legend()),
      h('p', { cls: 'quiet small' }, m.weeklyNote),
      h('div', {}, rules.days.map((day, index) => line(m.days[index], day, () => dayDialog(m.days[index], day, index))), h('div', { cls: 'day', 'aria-hidden': 'true' }, h('span'), hours(), h('span')))),
    card(h('h2', {}, m.special), h('p', { cls: 'quiet small' }, m.specialNote),
      dates.length > 0 && h('div', {}, dates.map((date) => line(`${m.shortDays[weekday(date)]} ${shortDate(date)}`, rules.dates[date], () => dayDialog(`${m.days[weekday(date)]} ${shortDate(date)}`, rules.dates[date], date)))),
      h('form', { cls: 'add', onsubmit: (event) => { event.preventDefault(); const date = event.target.date.value; dayDialog(`${m.days[weekday(date)]} ${shortDate(date)}`, planFor(rules, date), date); } },
        h('input', { type: 'date', name: 'date', required: true, min: now, value: shift(now, 1), 'aria-label': m.dateLabel }), h('button', {}, m.addSpecial))),
  ];
}

// key: 0-6 for a weekday, or a date.
function dayDialog(title, day, key) {
  const single = typeof key === 'string', { rules } = child();
  const rows = h('div', { cls: 'periods' });
  const addRow = (kind, from, to) => {
    const row = h('div', { cls: 'period' },
      h('select', { name: 'kind', 'aria-label': m.kindLabel }, h('option', { value: 'study', selected: kind === 'study' }, m.studyTime), h('option', { value: 'play', selected: kind === 'play' }, m.playTime)),
      h('input', { type: 'time', name: 'from', required: true, value: clock(from), 'aria-label': m.fromLabel }), h('input', { type: 'time', name: 'to', required: true, value: clock(to % 1440), 'aria-label': m.toLabel }),
      h('button', { type: 'button', cls: 'bare', 'aria-label': m.removePeriod, onclick: () => row.remove() }, '×'));
    rows.append(row);
  };
  [...day.study.map((p) => ['study', ...p]), ...day.play.map((p) => ['play', ...p])].sort((a, b) => a[1] - b[1]).forEach((row) => addRow(...row));
  const max = h('input', { type: 'number', min: 0, max: 1440, step: 5, required: true, value: day.max });
  const picks = m.days.map((name, index) => h('label', {}, h('input', { type: 'checkbox', value: index, checked: index === key }), m.shortDays[index]));
  open(title, [rows, h('button', { type: 'button', onclick: () => addRow('play', 840, 900) }, m.addPeriod),
    h('label', {}, m.maxPerDay, max),
    !single && h('fieldset', { cls: 'picks' }, h('legend', {}, m.applyTo), picks),
    single && rules.dates[key] && h('button', { type: 'button', cls: 'danger', onclick: async () => { const { [key]: gone, ...dates } = rules.dates; if (await save({ dates }, m.dropSpecial)) $('dialog').close(); } }, m.dropSpecialBtn)],
  m.saveBtn, async () => {
    const edited = { study: [], play: [], max: Number(max.value) };
    for (const row of rows.children) {
      const [kind, from, to] = ['[name=kind]', '[name=from]', '[name=to]'].map((name) => row.querySelector(name).value);
      if (minuteOf(from) >= (minuteOf(to) || 1440)) throw new Error(m.periodOrder(from, to));
      edited[kind].push([minuteOf(from), minuteOf(to) || 1440]); // midnight at the end is 24:00
    }
    if (single) return save({ dates: { ...rules.dates, [key]: edited } });
    const chosen = picks.map((pick) => pick.firstChild).filter((box) => box.checked).map((box) => Number(box.value));
    if (!chosen.length) throw new Error(m.pickDay);
    return save({ days: rules.days.map((old, index) => (chosen.includes(index) ? edited : old)) });
  });
}

// ----- Sites and programs -----

function sites() {
  const { rules } = child();
  const chips = (field, show = (x) => x) => h('div', { cls: 'chips' }, rules[field].map((item) => h('span', { cls: 'chip' }, h('span', {}, show(item)),
    h('button', { 'aria-label': m.removeItem(show(item)), onclick: () => save({ [field]: rules[field].filter((other) => other !== item) }, m.removedItem(show(item))) }, '×'))));
  const list = (title, note, field, placeholder) => card(h('h2', {}, title), h('p', { cls: 'quiet small' }, note),
    h('form', { cls: 'add', onsubmit: (event) => { event.preventDefault(); save({ [field]: [event.target.item.value, ...rules[field]] }, m.addedItem(event.target.item.value)); } },
      h('input', { name: 'item', required: true, placeholder, 'aria-label': title, autocapitalize: 'none' }), h('button', {}, m.add)), chips(field));
  const flag = (field, title, note) => h('label', { cls: 'switch' }, h('input', { type: 'checkbox', checked: rules[field], onchange: (event) => save({ [field]: event.target.checked }) }), h('span', {}, title, h('br'), h('span', { cls: 'quiet small' }, note)));
  const move = (item, from, to) => save({ [from]: rules[from].filter((other) => other !== item), [to]: [...rules[to], item] }, to === 'approved' ? m.allowedProg(item.name) : m.blockedProg(item.name));
  const programs = (field, other, action) => h('div', { cls: 'chips' }, rules[field].map((item) => h('span', { cls: 'chip', 'data-tip': item.id }, h('span', {}, item.name), h('button', { onclick: () => move(item, field, other) }, action))));
  return [
    list(m.studySitesTitle, m.studySitesNote, 'studySites', 'olm.vn'),
    list(m.blockedSitesTitle, m.blockedSitesNote, 'blockedSites', 'facebook.com'),
    list(m.closedAppsTitle, m.closedAppsNote, 'closedApps', 'RobloxPlayerBeta'),
    list(m.blockedAppsTitle, m.blockedAppsNote, 'blockedApps', 'TikTok'),
    card(h('h2', {}, m.selfInstalled), h('p', { cls: 'quiet small' }, m.selfInstalledNote),
      h('h3', {}, m.allowedH), rules.approved.length ? programs('approved', 'refused', m.blockBtn) : h('p', { cls: 'quiet' }, m.noneYet),
      rules.refused.length > 0 && [h('h3', {}, m.refusedH), programs('refused', 'approved', m.allowBtn)]),
    card(h('h2', {}, m.guards),
      flag('filterWeb', m.filterWebT, m.filterWebN),
      flag('allowVpn', m.allowVpnT, m.allowVpnN)),
  ];
}

// ----- Report -----

async function report() {
  const c = child(), day = reportDay ?? c.today, data = await ask('GET', `child/${c.id}/report?day=${day}`);
  const go = (date) => { reportDay = date; draw(); };
  const week = Array.from({ length: 7 }, (_, i) => { const date = shift(data.monday, i); return { study: 0, play: 0, ...data.week.find((d) => d.day === date), day: date }; });
  const sum = (key) => week.reduce((total, d) => total + d[key], 0);
  const chosen = week.find((d) => d.day === day);
  return [
    card(h('div', { cls: 'split' }, h('h2', {}, m.weekRange(shortDate(data.monday), shortDate(shift(data.monday, 6)))),
      h('span', {}, h('button', { cls: 'bare', 'aria-label': m.prevWeek, onclick: () => go(shift(data.monday, -1)) }, '‹'), h('button', { cls: 'bare', 'aria-label': m.nextWeek, disabled: shift(data.monday, 7) > c.today, onclick: () => go(shift(data.monday, 7)) }, '›'))),
    h('p', {}, m.studyPlay(duration(sum('study')), duration(sum('play')))), legend(),
    h('div', { cls: 'week' }, bars(week, { name: (d) => `${m.shortDays[weekday(d.day)]} ${shortDate(d.day)}`, press: (d) => d.day <= c.today && go(d.day), pressed: (d) => d.day === day }))),
    card(h('h2', {}, `${m.days[weekday(day)]} ${shortDate(day)}`),
      chosen.study + chosen.play ? [h('p', {}, m.dayUsage(duration(chosen.study), duration(chosen.play), chosen.first.slice(0, 5), chosen.last.slice(0, 5))),
        h('div', {}, ribbon(planFor(c.rules, day), data.timeline.filter((row) => row.mode !== 'event')), hours()),
        data.apps.length > 0 && [h('h3', {}, m.hApps), h('div', {}, bars(data.apps))],
        data.pages.length > 0 && [h('h3', {}, m.hPages), h('div', {}, bars(data.pages))]] : h('p', { cls: 'quiet' }, m.notUsedDay)),
    data.timeline.length > 0 && card(h('h2', {}, m.timelineH), h('p', { cls: 'quiet small' }, m.timelineNote), h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, m.thTime), h('th', {}, m.thApp), h('th', {}, m.thPage))),
      h('tbody', {}, data.timeline.map((row) => h('tr', {}, h('td', {}, row.mode === 'event' ? row.start.slice(0, 5) : `${row.start.slice(0, 5)}-${row.stop.slice(0, 5)}`), h('td', {}, appName(row.app)), h('td', {}, row.title)))))),
  ];
}

// ----- Settings -----

function settings() {
  const copy = (text) => navigator.clipboard.writeText(text).then(() => toast(m.copied), () => toast(m.copyHint));
  const key = /key=(\w+)/.exec(home.formula)[1];
  return [
    card(h('h2', {}, m.sheetTitle), h('p', { cls: 'quiet small' }, m.sheetNote),
      h('code', {}, home.formula), h('div', { cls: 'row' }, h('button', { cls: 'main', onclick: () => copy(home.formula) }, m.copyFormula),
        h('a', { cls: 'button', href: 'https://sheets.new', target: '_blank', rel: 'noopener' }, m.openSheets), h('a', { cls: 'button', href: `/log.csv?key=${key}&download=1` }, m.downloadExcel))),
    home.devices.map((device) => card(h('div', { cls: 'split' }, h('h2', {}, device.name), h('span', { cls: 'quiet small' }, h('span', { cls: `dot ${device.online ? 'on' : ''}` }), m.deviceVer(device.online ? m.deviceOn : m.deviceOff, device.version))),
      h('p', { cls: 'quiet small' }, m.net(device.net.org || m.netUnknown)),
      device.checks.length ? [h('h3', {}, m.checksH), h('ul', {}, device.checks.map((check) => h('li', {}, check)))] : h('p', {}, m.noWeak),
      home.children.filter((c) => c.device === device.id).map((c) => h('form', { cls: 'add', onsubmit: (event) => { event.preventDefault(); act(`child/${c.id}/name`, { name: event.target.name.value }, m.renamed); } },
        h('input', { name: 'name', value: c.name, maxlength: 40, 'aria-label': m.childName }), h('button', {}, m.rename))),
      h('div', { cls: 'split' }, h('span', { cls: 'small' }, m.removeKey, h('b', {}, device.removeKey)),
        h('button', { cls: 'danger', onclick: () => open(m.forgetTitle(device.name), [h('p', {}, m.forgetBody(device.removeKey))], m.delete, async () => { await ask('DELETE', `device/${device.id}`, {}); await refresh(); return true; }) }, m.forgetBtn)))),
    card(h('h2', {}, m.addDevice), h('p', { cls: 'quiet small' }, m.addDeviceNote), h('button', { onclick: async (event) => { const { address } = await ask('POST', 'pair', {}); event.target.replaceWith(h('code', {}, address)); } }, m.getAddress)),
    card(h('h2', {}, m.managers), h('ul', { cls: 'events' }, home.parents.map((parent) => h('li', {}, h('span', {}, parent.name), home.parents.length > 1 && h('button', { cls: 'bare danger', onclick: async () => { try { await ask('DELETE', `parent/${parent.chat}`, {}); await refresh(); } catch (problem) { toast(problem.message); } } }, m.removeParent)))),
      h('p', { cls: 'quiet small' }, m.inviteNote)),
  ];
}

// ----- Page -----

const VIEWS = { today, schedule, sites, report, settings };
let drawing = 0;
async function draw() {
  const turn = ++drawing;
  document.documentElement.lang = lang;
  $('children').setAttribute('aria-label', m.pickChild);
  $('tabs').setAttribute('aria-label', m.sections);
  $('tabs').replaceChildren(...Object.entries(TAB_ICONS).map(([name, icon]) => h('button', { 'aria-current': name === tab ? 'page' : undefined, onclick: () => { tab = name; reportDay = null; scrollTo(0, 0); draw(); } }, h('span', { cls: 'ind' }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: icon }))), m.tabs[name])));
  $('children').replaceChildren(...(home.children.length > 1 ? home.children.map((c) => h('button', { cls: c === child() ? 'main' : '', 'aria-pressed': String(c === child()), onclick: () => { childId = localStorage.child = c.id; reportDay = null; draw(); } }, c.name)) : home.children.map((c) => h('b', {}, c.name))));
  const content = home.children.length || tab === 'settings' ? await VIEWS[tab]() : [card(h('h2', {}, m.noDevices), h('p', {}, m.noDevicesBody))];
  if (turn === drawing) $('view').replaceChildren(...content.flat(9).filter(Boolean)); // a slower, older drawing must not win
}

function closed() { $('tabs').replaceChildren(); $('view').replaceChildren(card(h('h2', {}, m.reopenTitle), h('p', {}, m.reopenBody))); }

// One tooltip for everything with data-tip, by pointer and by keyboard.
function tip(event) {
  const target = event.target.closest?.('[data-tip]');
  $('tip').hidden = !target || event.type === 'focusout';
  if (!target) return;
  $('tip').textContent = target.dataset.tip;
  const box = target.getBoundingClientRect(), x = event.clientX ?? box.left + 40, y = event.clientY ?? box.top;
  Object.assign($('tip').style, { left: `${Math.min(x + 12, innerWidth - $('tip').offsetWidth - 8)}px`, top: `${Math.max(y - $('tip').offsetHeight - 10, 8)}px` });
}
for (const type of ['pointermove', 'focusin', 'focusout']) document.addEventListener(type, tip);

async function start() {
  const telegram = /tgWebAppData=([^&]+)/.exec(location.hash)?.[1], code = /login=(\w+)/.exec(location.hash)?.[1], wanted = /^#(\w+)/.exec(location.hash)?.[1];
  if (VIEWS[wanted]) tab = wanted;
  if (telegram || code) {
    const response = await fetch('/web/enter', { method: 'POST', body: JSON.stringify(telegram ? { telegram: decodeURIComponent(telegram) } : { code }) });
    const answer = await response.json();
    history.replaceState(null, '', '/');
    if (!response.ok && !token) return closed();
    if (response.ok) localStorage.token = token = answer.token;
  }
  if (!token) return closed();
  await refresh();
  setInterval(() => { if (!document.hidden && !$('dialog').open && tab === 'today') refresh().catch(() => {}); }, 15000);
}
addEventListener('unhandledrejection', ({ reason }) => toast(reason.message)); // whatever fails says so
start();
