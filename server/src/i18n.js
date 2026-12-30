// Every parent-facing string, in Vietnamese and English. The family picks one language at onboarding
// (stored in kv under 'lang'); free-text understanding stays Vietnamese, so English steers to commands.
//
// t(lang) returns the dictionary for that language. Values are plain strings, or (...args) => string.

const vi = {
  // ----- Onboarding and help -----
  manageButton: 'Quản lý',
  privateBot: 'Đây là bot riêng của một gia đình. Bạn cần lời mời từ người đang quản lý.',
  defaultParentName: 'Bố mẹ',
  chooseLanguage: 'Chọn ngôn ngữ / Choose your language:',
  languageSet: 'Đã chuyển sang tiếng Việt',
  hi: (name) => `Chào ${name}.`,
  invitedAdded: 'Bạn đã được thêm vào nhóm quản lý.',
  pairNext: 'Bước tiếp theo là kết nối máy của con.',
  notUnderstood: 'Tôi chưa hiểu câu đó.',
  help: `Bạn cứ nhắn như nói chuyện, ví dụ:

• <i>thêm 30 phút</i>, <i>cho chơi thêm nửa tiếng</i>
• <i>khoá máy ngay</i>, <i>mở khoá</i>
• <i>con đang làm gì</i>, <i>báo cáo hôm nay</i>, <i>báo cáo tuần</i>
• <i>chặn youtube</i>, <i>bỏ chặn youtube</i>
• <i>cho mở youtube trong giờ học</i>
• <i>giờ học thứ 2 đến thứ 6 19h-21h</i>
• <i>mai cho chơi từ 14h đến 17h</i>, <i>mai con được nghỉ</i>
• <i>tối đa 90 phút cuối tuần</i>
• <i>nhắn con: xuống ăn cơm nhé</i> (hiện trên màn hình của con)
• <i>excel</i>, <i>thêm máy</i>, <i>kiểm tra máy</i>
• /moi mời người cùng quản lý, /lang đổi ngôn ngữ`,

  // ----- perform (confirmations) -----
  noChange: (name) => `${name}: vốn đã như vậy, không có gì thay đổi.`,
  willApplyOnline: 'Máy con nhận trong khoảng 15 giây.',
  willApplyOffline: 'Máy con đang tắt, sẽ áp dụng khi bật lại.',
  undoBtn: 'Hoàn tác',
  okExtra: (m) => `thêm ${m} phút, không trừ vào giờ chơi.`,
  okLock: 'khoá máy tới hết hôm nay.',
  okUnlock: 'mở khoá, chạy theo lịch bình thường.',
  fromParents: (text) => `Bố mẹ nhắn: ${text}`,
  okSay: (name, text) => `💬 Sẽ hiện trên màn hình của ${name}: "${text}"`,
  okBlock: (what) => `chặn ${what}.`,
  okUnblock: (what) => `bỏ chặn ${what}. Trong giờ học vẫn chỉ mở được trang học.`,
  okCloseInStudy: (what) => `${what} không dùng được trong giờ học.`,
  okAllowInStudy: (site) => `mở được ${site} trong giờ học.`,
  sayPlay: 'giờ chơi',
  sayStudy: 'giờ học',
  okPlan: (kind, when, periods) => `${kind} ${when} là ${periods}.`,
  okMax: (m, when) => `chơi tối đa ${m} phút ${when}.`,
  okHoliday: (when) => `${when} được nghỉ: không có giờ học, giờ chơi như thứ bảy.`,
  undone: (name) => `↩️ ${name}: đã trả lại như trước.`,
  nothingUndo: 'Không còn gì để hoàn tác.',

  // ----- statusCard -----
  modeStudy: '📘 Đang trong giờ học',
  modePlay: '🎮 Đang trong giờ chơi',
  modeExtra: '🎁 Đang dùng giờ bố mẹ cho thêm',
  modeLocked: '🔒 Máy đang khoá',
  left: (n) => `, còn ${n} phút`,
  nobody: '💤 Không ai dùng máy',
  offline: (clk, date) => `⚪ Máy tắt, thấy lần cuối ${clk} ngày ${date}`,
  todayLine: (study, play, max) => `Hôm nay: học ${study}, chơi ${play} (tối đa ${max} phút)`,
  plusMin: (m) => `+${m} phút`,
  unlockBtn: 'Mở khoá',
  lockBtn: 'Khoá ngay',
  refreshBtn: 'Làm mới',

  // ----- schedule -----
  days: ['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'],
  dayRange: (from, to) => `${from} đến ${to.toLowerCase()}`,
  schedLine: (study, play, max) => `học ${study}; chơi ${play}, tối đa ${max} phút`,
  schedNone: 'không',
  schedTitle: (name) => `📅 Lịch của <b>${name}</b>`,
  schedSpecial: (d, mo) => `Riêng ${d}/${mo}`,
  editSchedBtn: 'Sửa lịch',

  // ----- checks -----
  checksFound: (name) => `🛡 Nên sửa trên máy của <b>${name}</b>:`,
  checksNone: (name) => `🛡 Máy của <b>${name}</b> không có điểm yếu nào HomeHours thấy được.`,

  // ----- pair / invite / web / sheet -----
  pair: (host, code) => `💻 <b>Kết nối máy của con</b>\n\n1. Trên máy của con, mở địa chỉ:\n<code>${host}/s/${code}</code>\n2. Tải và chạy <b>HomeHours.exe</b>.\n3. Bấm <b>Cài đặt</b>.\n\nMã dùng được một lần, trong 24 giờ. Xong thì tôi nhắn cho bạn.`,
  invite: (username, code) => `Gửi liên kết này cho người cùng quản lý. Dùng được một lần, trong 24 giờ. Người đó sẽ có quyền như bạn.\n\nhttps://t.me/${username}?start=${code}`,
  webLink: (origin, code) => `Bấm nút để mở ngay trong Telegram, hoặc mở trên máy tính bằng liên kết này (dùng một lần, trong 10 phút):\n${origin}/#login=${code}`,
  sheet: (formula) => `📄 <b>Nhật ký trên Google Sheets</b>\n\n1. Mở <a href="https://sheets.new">sheets.new</a>\n2. Dán công thức này vào ô A1, bấm <b>Cho phép truy cập</b>:\n<code>${formula}</code>\n\n`
    + 'Bảng tự cập nhật khoảng một giờ một lần, gồm 5.000 dòng mới nhất. Muốn riêng một tháng thì thêm <code>&amp;month=2026-12</code> ngay trước dấu ngoặc kép cuối.\n\nAi có công thức là đọc được nhật ký. Lỡ lộ thì bấm nút dưới.',
  newKeyBtn: 'Đổi khoá, công thức cũ hết dùng được',
  manageLink: 'Trang quản lý',
  viewDetails: 'Xem chi tiết',

  // ----- taps (toasts and replaced lines) -----
  answered: 'Đã trả lời con',
  alreadyAnswered: 'Đã có người trả lời rồi',
  undoneToast: 'Đã hoàn tác',
  newerChange: 'Đã có thay đổi mới hơn',
  undoneLine: '↩️ Đã hoàn tác.',
  cantUndoLine: 'Không hoàn tác được vì đã có thay đổi mới hơn.',
  netSaved: 'Đã ghi nhớ mạng này',
  keyChanged: 'Đã đổi khoá',
  noSuchPc: 'Không còn máy này',
  addedMin: (m) => `Đã thêm ${m} phút`,
  lockedToast: 'Đã khoá',
  unlockedToast: 'Đã mở khoá',

  // ----- reports -----
  notUsedDay: 'Hôm đó con không dùng máy.',
  dayUsage: (study, play, from, to) => `Học ${study}, chơi ${play}. Dùng máy từ ${from} đến ${to}.`,
  hApps: 'Ứng dụng',
  hPages: 'Trang web',
  hNotes: 'Ghi chú',
  digestTop: (app) => `. Nhiều nhất: ${app}`,
  digestWarn: (n) => `\n⚠️ ${n} việc cần để ý`,
  digest: (name, date, study, play, extra) => `📱 <b>${name}</b> · ${date}\nHọc ${study}, chơi ${play}${extra}`,
  cmpSame: ' (như tuần trước)',
  cmpMore: (d) => ` (nhiều hơn tuần trước ${d})`,
  cmpLess: (d) => ` (ít hơn tuần trước ${d})`,
  weekTitle: (a, b, name) => `📊 <b>Tuần ${a} đến ${b} của ${name}</b>`,
  notUsedWeek: 'Tuần này con không dùng máy.',
  wStudy: (x) => `Học ${x}`,
  wPlay: (x) => `Chơi ${x}`,
  daysShort: ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'],
  legend: '🟦 học  🟧 chơi',
  hMostUsed: 'Dùng nhiều nhất',
  hPagesLongest: 'Trang xem lâu nhất',
  hWorthNoting: 'Cần để ý',
  nothingUnusual: 'Không có gì bất thường.',
  asksLine: (asked, given) => `Con xin thêm giờ ${asked} lần, được cho ${given} lần.`,
  csvHeader: 'Ngày,Bắt đầu,Kết thúc,Phút,Ai,Loại,Ứng dụng hoặc sự kiện,Trang web',
  csvStudy: 'Giờ học',
  csvPlay: 'Giờ chơi',
  csvExtra: 'Cho thêm',
  csvEvent: 'Sự kiện',

  // ----- questions from the child -----
  askTime: (m, reason) => `xin thêm <b>${m} phút</b>${reason}`,
  askSite: (site, reason) => `xin mở trang <b>${site}</b> trong giờ học${reason}`,
  askApp: (name) => `mở phần mềm lạ <b>${name}</b>, máy đã đóng lại`,
  askReason: (r) => `\nLý do: ${r}`,
  askGiveMin: (m) => `Cho ${m} phút`,
  askNo: 'Không',
  askAllow: 'Cho phép',
  outcomeNo: 'không',
  outcomeMin: (m) => `cho ${m} phút`,
  outcomeAllow: 'cho phép',
  forChildTime: (yes, mins) => yes ? `Bố mẹ đã cho thêm ${mins} phút.` : 'Bố mẹ chưa cho thêm giờ lần này.',
  forChildSite: (yes, site) => yes ? `Mở lại ${site} được rồi.` : `Bố mẹ chưa cho mở ${site}.`,
  forChildApp: (yes, name) => yes ? `Mở lại ${name} được rồi.` : `Bố mẹ không cho dùng ${name}.`,

  // ----- messages triggered by the PC -----
  paired: (pc, names, removeKey) => `✅ Đã kết nối máy <b>${pc}</b> của <b>${names}</b>.\n`
    + `Giờ học, giờ chơi đang theo mẫu có sẵn. Nhắn "lịch" để xem và sửa.\n\nMã gỡ cài đặt: <code>${removeKey}</code>. Chỉ cần khi muốn gỡ HomeHours khỏi máy này.`,
  opened: (name, clk) => `👋 <b>${name}</b> vừa mở máy lúc ${clk}.`,
  netTrustBtn: 'Mạng này bình thường, mở lại',
  defaultPc: 'Máy tính',

  // ----- new versions of HomeHours -----
  updated: (version, notes) => `⬆️ HomeHours đã lên bản <b>${version}</b>. Máy của con tự lên theo trong vài phút, hoặc khi được bật lại.\n<a href="${notes}">Có gì mới</a>`,
  newVersion: (version, running, zip, notes) => `🆕 Đã có HomeHours <b>${version}</b>, nhà bạn đang dùng ${running}.\n\nĐể lên bản mới:\n1. Trên máy tính, tải <a href="${zip}">bộ cài ${version}</a> rồi giải nén.\n`
    + `2. Mở thư mục <b>server</b>, bấm đúp <b>setup.cmd</b>.\n3. Khi được hỏi, tạo chìa khoá tự cập nhật. Từ lần sau HomeHours tự lên bản mới.\n\nLịch, nhật ký và các máy đã kết nối giữ nguyên. <a href="${notes}">Có gì mới</a>`,

  // ----- what can be wrong with what someone typed or tapped (see Problem below) -----
  errors: {
    badPeriod: (text) => `"${text}" chưa đúng, viết như 19:00-21:00`,
    manyPeriods: () => 'Quá nhiều khung giờ trong một ngày',
    periodOrder: (from, to) => `Khung ${from}-${to}: giờ kết thúc phải sau giờ bắt đầu và không quá 24:00`,
    badMax: () => 'Số phút chơi tối đa phải từ 0 đến 1440',
    badDay: () => 'Ngày chưa đúng',
    badSite: (text) => `"${text}" không giống địa chỉ trang web, viết như olm.vn`,
    badApp: (text) => `"${text}" không giống tên chương trình`,
    gone: () => 'Không còn tài khoản này',
    busy: () => 'Hai người đang sửa cùng lúc, thử lại nhé',
    notSelf: () => 'Không tự gỡ mình được',
    notJunior: () => 'Bạn chỉ gỡ được người quản lý được mời vào sau bạn',
    signIn: () => 'Phiên đã hết. Mở lại từ Telegram nhé.',
    notInvited: () => 'Bạn chưa được mời vào nhóm quản lý, hoặc liên kết đã hết hạn.',
    noAccount: () => 'Chưa chọn tài khoản của con',
    badCode: () => 'Mã không đúng hoặc đã hết hạn. Nhắn "thêm máy" cho bot để lấy mã mới.',
  },

  // ----- events (how each thing a PC reports reads in the log and alerts) -----
  events: {
    start: () => 'Máy bật',
    stop: () => 'Máy tắt',
    signin: () => 'Con mở máy',
    locked: (what) => `Máy khoá. ${what}`,
    closed: (what) => `Đã đóng ${what} trong giờ học`,
    browser: (what) => `Đã đóng trình duyệt không lọc được: ${what}`,
    tool: (what) => `Đã đóng công cụ hệ thống: ${what}`,
    refused: (what) => `Đã đóng ${what}, bố mẹ không cho dùng`,
    unknown: (what) => `Đã đóng phần mềm lạ: ${what}`,
    study_site: (what) => `Trang không nằm trong danh sách học: ${what}`,
    installed: (what) => `Đã cài phần mềm: ${what}`,
    new_service: (what) => `Windows có dịch vụ mới: ${what}`,
    updated: (what) => `HomeHours tự cập nhật lên ${what}`,
    error: (what) => `HomeHours gặp lỗi: ${what}`,
    bad_site: (what) => `Con vừa thử mở trang bị lọc: ${what}`,
    bypass: (what) => `Đã chặn phần mềm có thể dùng để lách: ${what}`,
    vpn: (what) => `Đã ngắt kết nối VPN: ${what}`,
    network: (what) => `Máy đang đi qua mạng lạ, có thể là VPN: ${what}. Máy đã khoá.`,
    companion: () => 'Con tắt HomeHours nhiều lần liên tiếp. Máy đã khoá.',
    safe_mode: () => 'Máy được bật ở Safe Mode. Máy đã khoá.',
    gap: (what) => `Máy đã chạy mà không có HomeHours: ${what}`,
    clock: (what) => `Giờ của máy bị chỉnh lệch ${what}. HomeHours vẫn dùng giờ đúng.`,
    admin_rights: (what) => `Tài khoản ${what} vừa được nâng thành quản trị viên. Đã hạ lại.`,
    admin_signin: (what) => `Tài khoản quản trị ${what} vừa đăng nhập vào máy`,
    elevated: (what) => `Có người nhập mật khẩu quản trị trong phiên của con để chạy ${what}`,
    removed: () => 'HomeHours vừa được gỡ khỏi máy',
    account: (what) => `Máy có tài khoản Windows mới: ${what}`,
    silent: () => 'Mất liên lạc với máy dù máy chưa tắt. Có thể do mất mạng, tắt nguồn, hoặc có người can thiệp.',
  },
};

const en = {
  // ----- Onboarding and help -----
  manageButton: 'Manage',
  privateBot: "This is one family's private bot. You need an invite from whoever manages it.",
  defaultParentName: 'Parent',
  chooseLanguage: 'Chọn ngôn ngữ / Choose your language:',
  languageSet: 'Switched to English',
  hi: (name) => `Hi ${name}.`,
  invitedAdded: "You've been added to the management group.",
  pairNext: "The next step is to connect your child's PC.",
  notUnderstood: "I didn't understand that. In English I only know the commands below.",
  help: `Tap <b>Manage</b> (the menu button) to open the management page: schedules, blocking, a message to your child and more. Or use these commands:

• /menu - what your child is doing now
• /add 30 - give 30 more minutes
• /lock - lock the PC now
• /unlock - unlock it
• /undo - undo the last change
• /today, /week - reports
• /schedule - view study &amp; play hours
• /web - open the management page
• /sheet - export the log to a spreadsheet
• /pair - connect a PC
• /invite - add another parent
• /checks - weak spots of your child's PC
• /lang - change the language`,

  // ----- perform (confirmations) -----
  noChange: (name) => `${name}: already set that way - nothing changed.`,
  willApplyOnline: 'The PC will apply this within about 15 seconds.',
  willApplyOffline: "The PC is off; it'll apply when it's back on.",
  undoBtn: 'Undo',
  okExtra: (m) => `added ${m} min, not counted against play time.`,
  okLock: 'locked for the rest of today.',
  okUnlock: 'unlocked - back to the normal schedule.',
  fromParents: (text) => `From your parents: ${text}`,
  okSay: (name, text) => `💬 Will show on ${name}'s screen: "${text}"`,
  okBlock: (what) => `blocked ${what}.`,
  okUnblock: (what) => `unblocked ${what}. During study time only study sites stay open.`,
  okCloseInStudy: (what) => `${what} can't be used during study time.`,
  okAllowInStudy: (site) => `${site} is allowed during study time.`,
  sayPlay: 'Play time',
  sayStudy: 'Study time',
  okPlan: (kind, when, periods) => `${kind} ${when} is ${periods}.`,
  okMax: (m, when) => `up to ${m} min of play ${when}.`,
  okHoliday: (when) => `${when} off: no study time, play time like Saturday.`,
  undone: (name) => `↩️ ${name}: restored to before.`,
  nothingUndo: 'Nothing left to undo.',

  // ----- statusCard -----
  modeStudy: '📘 In study time',
  modePlay: '🎮 In play time',
  modeExtra: '🎁 Using bonus time from parents',
  modeLocked: '🔒 PC is locked',
  left: (n) => `, ${n} min left`,
  nobody: '💤 Nobody using the PC',
  offline: (clk, date) => `⚪ PC off, last seen ${clk} on ${date}`,
  todayLine: (study, play, max) => `Today: study ${study}, play ${play} (up to ${max} min)`,
  plusMin: (m) => `+${m} min`,
  unlockBtn: 'Unlock',
  lockBtn: 'Lock now',
  refreshBtn: 'Refresh',

  // ----- schedule -----
  days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  dayRange: (from, to) => `${from} to ${to}`,
  schedLine: (study, play, max) => `study ${study}; play ${play}, up to ${max} min`,
  schedNone: 'none',
  schedTitle: (name) => `📅 <b>${name}</b>'s schedule`,
  schedSpecial: (d, mo) => `${d}/${mo} only`,
  editSchedBtn: 'Edit schedule',

  // ----- checks -----
  checksFound: (name) => `🛡 Worth fixing on <b>${name}</b>'s PC:`,
  checksNone: (name) => `🛡 <b>${name}</b>'s PC has no weak spots HomeHours can see.`,

  // ----- pair / invite / web / sheet -----
  pair: (host, code) => `💻 <b>Connect your child's PC</b>\n\n1. On your child's PC, open:\n<code>${host}/s/${code}</code>\n2. Download and run <b>HomeHours.exe</b>.\n3. Click <b>Install</b>.\n\nThe code works once, for 24 hours. I'll message you when it's done.`,
  invite: (username, code) => `Send this link to another parent. It works once, for 24 hours, and gives them the same access as you.\n\nhttps://t.me/${username}?start=${code}`,
  webLink: (origin, code) => `Tap the button to open it in Telegram, or open it on a computer with this link (works once, for 10 minutes):\n${origin}/#login=${code}`,
  sheet: (formula) => `📄 <b>Log in Google Sheets</b>\n\n1. Open <a href="https://sheets.new">sheets.new</a>\n2. Paste this formula into cell A1 and click <b>Allow access</b>:\n<code>${formula}</code>\n\n`
    + 'The sheet refreshes about once an hour with the latest 5,000 rows. For a single month, add <code>&amp;month=2026-12</code> just before the final quote.\n\nAnyone with the formula can read the log. If it leaks, tap the button below.',
  newKeyBtn: 'Change key (old formula stops working)',
  manageLink: 'Management page',
  viewDetails: 'View details',

  // ----- taps -----
  answered: 'Answered',
  alreadyAnswered: 'Someone already answered',
  undoneToast: 'Undone',
  newerChange: 'A newer change exists',
  undoneLine: '↩️ Undone.',
  cantUndoLine: "Can't undo - a newer change exists.",
  netSaved: 'Saved this network',
  keyChanged: 'Key changed',
  noSuchPc: 'That PC is gone',
  addedMin: (m) => `Added ${m} min`,
  lockedToast: 'Locked',
  unlockedToast: 'Unlocked',

  // ----- reports -----
  notUsedDay: 'No PC use that day.',
  dayUsage: (study, play, from, to) => `Study ${study}, play ${play}. Used the PC ${from}-${to}.`,
  hApps: 'Apps',
  hPages: 'Web pages',
  hNotes: 'Notes',
  digestTop: (app) => `. Most used: ${app}`,
  digestWarn: (n) => `\n⚠️ ${n} to check`,
  digest: (name, date, study, play, extra) => `📱 <b>${name}</b> · ${date}\nStudy ${study}, play ${play}${extra}`,
  cmpSame: ' (same as last week)',
  cmpMore: (d) => ` (${d} more than last week)`,
  cmpLess: (d) => ` (${d} less than last week)`,
  weekTitle: (a, b, name) => `📊 <b>${name}'s week ${a}-${b}</b>`,
  notUsedWeek: 'No PC use this week.',
  wStudy: (x) => `Study ${x}`,
  wPlay: (x) => `Play ${x}`,
  daysShort: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  legend: '🟦 study  🟧 play',
  hMostUsed: 'Most used',
  hPagesLongest: 'Pages viewed longest',
  hWorthNoting: 'Worth noting',
  nothingUnusual: 'Nothing unusual.',
  asksLine: (asked, given) => `Asked for more time ${asked}×, granted ${given}×.`,
  csvHeader: 'Date,Start,End,Minutes,Who,Type,App or event,Web page',
  csvStudy: 'Study',
  csvPlay: 'Play',
  csvExtra: 'Bonus',
  csvEvent: 'Event',

  // ----- questions from the child -----
  askTime: (m, reason) => `is asking for <b>${m} more min</b>${reason}`,
  askSite: (site, reason) => `wants to open <b>${site}</b> during study time${reason}`,
  askApp: (name) => `opened an unknown app <b>${name}</b>; the PC closed it`,
  askReason: (r) => `\nReason: ${r}`,
  askGiveMin: (m) => `Give ${m} min`,
  askNo: 'No',
  askAllow: 'Allow',
  outcomeNo: 'no',
  outcomeMin: (m) => `${m} min`,
  outcomeAllow: 'allowed',
  forChildTime: (yes, mins) => yes ? `Your parents gave you ${mins} more minutes.` : "Your parents didn't add more time for now.",
  forChildSite: (yes, site) => yes ? `You can open ${site} again now.` : `Your parents didn't allow ${site}.`,
  forChildApp: (yes, name) => yes ? `You can open ${name} again now.` : `Your parents don't allow ${name}.`,

  // ----- messages triggered by the PC -----
  paired: (pc, names, removeKey) => `✅ Connected <b>${pc}</b> for <b>${names}</b>.\n`
    + `Study and play hours use the default template. Send "/schedule" to view and edit.\n\nUninstall key: <code>${removeKey}</code>. You only need it to remove HomeHours from this PC.`,
  opened: (name, clk) => `👋 <b>${name}</b> just turned on the PC at ${clk}.`,
  netTrustBtn: 'This network is fine, allow it',
  defaultPc: 'PC',

  // ----- new versions of HomeHours -----
  updated: (version, notes) => `⬆️ HomeHours is now version <b>${version}</b>. Your child's PC follows within a few minutes, or when it is next turned on.\n<a href="${notes}">What's new</a>`,
  newVersion: (version, running, zip, notes) => `🆕 HomeHours <b>${version}</b> is out, you have ${running}.\n\nTo get it:\n1. On a computer, download <a href="${zip}">HomeHours ${version}</a> and unzip it.\n`
    + `2. Open the <b>server</b> folder and double-click <b>setup.cmd</b>.\n3. When it asks, create the update key. From then on HomeHours updates itself.\n\nSchedules, logs and connected PCs stay as they are. <a href="${notes}">What's new</a>`,

  // ----- what can be wrong with what someone typed or tapped -----
  errors: {
    badPeriod: (text) => `"${text}" isn't right, write it like 19:00-21:00`,
    manyPeriods: () => 'Too many time windows in one day',
    periodOrder: (from, to) => `Window ${from}-${to}: the end must be after the start, and 24:00 at the latest`,
    badMax: () => 'The play limit must be between 0 and 1440 minutes',
    badDay: () => "That date isn't right",
    badSite: (text) => `"${text}" doesn't look like a website address, write it like khanacademy.org`,
    badApp: (text) => `"${text}" doesn't look like a program name`,
    gone: () => 'That account is gone',
    busy: () => 'Two people are editing at once, try again',
    notSelf: () => "You can't remove yourself",
    notJunior: () => 'You can only remove managers who joined after you',
    signIn: () => 'You have been signed out. Open it again from Telegram.',
    notInvited: () => "You haven't been invited to manage this family, or the link has expired.",
    noAccount: () => "No child's account was chosen",
    badCode: () => 'That code is wrong or has expired. Send /pair to the bot to get a new one.',
  },

  // ----- events -----
  events: {
    start: () => 'PC on',
    stop: () => 'PC off',
    signin: () => 'Child signed in',
    locked: (what) => `PC locked. ${what}`,
    closed: (what) => `Closed ${what} during study time`,
    browser: (what) => `Closed a browser that can't be filtered: ${what}`,
    tool: (what) => `Closed a system tool: ${what}`,
    refused: (what) => `Closed ${what} - not allowed by parents`,
    unknown: (what) => `Closed an unknown app: ${what}`,
    study_site: (what) => `Page not on the study list: ${what}`,
    installed: (what) => `Software installed: ${what}`,
    new_service: (what) => `Windows has a new service: ${what}`,
    updated: (what) => `HomeHours updated itself to ${what}`,
    error: (what) => `HomeHours hit an error: ${what}`,
    bad_site: (what) => `Child tried to open a filtered site: ${what}`,
    bypass: (what) => `Blocked software that could be used to get around the rules: ${what}`,
    vpn: (what) => `Disconnected a VPN: ${what}`,
    network: (what) => `The PC is going through an unknown network, possibly a VPN: ${what}. The PC is locked.`,
    companion: () => 'HomeHours was closed several times in a row. The PC is locked.',
    safe_mode: () => 'The PC was started in Safe Mode. The PC is locked.',
    gap: (what) => `The PC ran without HomeHours: ${what}`,
    clock: (what) => `The PC clock was shifted by ${what}. HomeHours still uses the correct time.`,
    admin_rights: (what) => `Account ${what} was just made an administrator. It has been demoted.`,
    admin_signin: (what) => `Administrator account ${what} just signed in`,
    elevated: (what) => `Someone entered an administrator password in your child's session to run ${what}`,
    removed: () => 'HomeHours was just removed from the PC',
    account: (what) => `The PC has a new Windows account: ${what}`,
    silent: () => 'Lost contact with the PC even though it has not shut down. Could be a dropped network, a power loss, or tampering.',
  },
};

const dicts = { vi, en };
export const LANGS = ['vi', 'en'];
export const t = (lang) => dicts[lang] ?? vi;

// Something the parent has to put right, thrown where the family's language is not known: a key of errors above.
export class Problem extends Error { constructor(key, ...details) { super(key); this.details = details; } }
export const explain = (error, lang) => (error instanceof Problem ? t(lang).errors[error.message](...error.details) : error.message);

// Telegram's slash-command menu, per language. English names are aliases that bot.js expands to the
// same Vietnamese sentences the parser understands.
const COMMANDS = {
  vi: [
    ['menu', 'Con đang làm gì'], ['them', 'Cho thêm giờ, ví dụ /them 30'], ['khoa', 'Khoá máy ngay'], ['mo', 'Mở khoá'], ['homnay', 'Báo cáo hôm nay'],
    ['tuan', 'Báo cáo tuần'], ['lich', 'Xem lịch'], ['web', 'Trang quản lý'], ['excel', 'Nhật ký ra bảng tính'], ['themmay', 'Kết nối một máy'],
    ['moi', 'Mời người cùng quản lý'], ['kiemtra', 'Điểm yếu của máy con'], ['trogiup', 'Nhắn được những gì'], ['lang', 'Ngôn ngữ / Language'],
  ],
  en: [
    ['menu', 'What your child is doing'], ['add', 'Give more time, e.g. /add 30'], ['lock', 'Lock the PC now'], ['unlock', 'Unlock'], ['today', "Today's report"],
    ['week', 'Weekly report'], ['schedule', 'View the schedule'], ['web', 'Management page'], ['sheet', 'Log to a spreadsheet'], ['pair', 'Connect a PC'],
    ['invite', 'Add another parent'], ['checks', "Your child's PC weak spots"], ['help', 'What you can send'], ['lang', 'Language / Ngôn ngữ'],
  ],
};
export const commandList = (lang) => (COMMANDS[lang] ?? COMMANDS.vi).map(([command, description]) => ({ command, description }));
