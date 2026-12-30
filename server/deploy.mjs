// Puts the server on your own free Cloudflare account and connects the bot. Run it again after every change:
//     node deploy.mjs

import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fetchRelease } from './src/update.js';

process.chdir(import.meta.dirname);
console.log(`HomeHours - dựng máy chủ (làm một lần, khoảng 10 phút)

Chuẩn bị 3 thứ, đều miễn phí:
  1) Tài khoản Cloudflare - lát nữa trình duyệt tự mở để bạn đăng nhập (chưa có thì bấm "Sign Up", không cần thẻ).
  2) Bot Telegram - mở @BotFather, nhắn /newbot, đặt tên; nó đưa một "token", lát nữa dán vào đây.
  3) Chỉ khi bạn sửa mã nguồn: Build Tools for Visual Studio, chọn ".NET desktop build tools". Không sửa gì thì bỏ qua - HomeHours.exe tải sẵn từ GitHub.

Cứ làm theo từng dòng hiện ra bên dưới. Không phải mở thêm file hay lệnh nào khác.

HomeHours - set up the server (once, about 10 minutes)

You need three things, all free:
  1) A Cloudflare account - the browser opens in a moment so you can sign in (no account yet? click "Sign Up", no card needed).
  2) A Telegram bot - open @BotFather, send /newbot, pick a name; it gives you a "token" to paste here later.
  3) Only if you change the source: Build Tools for Visual Studio with ".NET desktop build tools". If you change nothing, skip it - HomeHours.exe is downloaded from GitHub.

Just follow the lines below. There is no other file to open and no other command to run.`);
const step = (text) => console.log(`\n${text}`);
function wrangler(args, { input, show } = {}) {
  const result = spawnSync('npx', ['--yes', 'wrangler@4', ...args], { shell: true, encoding: 'utf8', input, stdio: show ? 'inherit' : [input ? 'pipe' : 'inherit', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' } }); // the banner advertises another tool, which puzzles a parent
  if (result.status !== 0) { console.error(`${result.stdout ?? ''}${result.stderr ?? ''}`); process.exit(1); }
  return result.stdout ?? '';
}

// From source when this PC can build it; otherwise the signed program of this exact version from the release, so no Build Tools are needed.
step('Tạo HomeHours.exe... Building HomeHours.exe...');
const version = /Version = "([\d.]+)"/.exec(readFileSync('../agent/src/Program.cs', 'utf8'))[1];
const built = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '..\\agent\\build.ps1'], { stdio: 'inherit' }).status;
if (built === 2) { // no C# compiler on this PC: take the signed program from GitHub instead of building it
  step(`Máy không có trình biên dịch C#. Tải HomeHours.exe ${version} đã ký từ GitHub... No C# compiler here. Downloading the signed HomeHours.exe ${version} from GitHub...`);
  try {
    const release = await fetchRelease(version); // same file the families update from; its signature is checked
    const bytes = release.part(release.files[release.manifest['/HomeHours.exe'].hash].at);
    writeFileSync('public/HomeHours.exe', Buffer.from(Buffer.from(bytes).toString('utf8'), 'base64'));
  } catch (error) {
    console.error(`\nMáy thiếu trình biên dịch C# và cũng chưa tải được HomeHours.exe ${version} từ GitHub: ${error.message}
Cài Build Tools for Visual Studio (miễn phí, chọn ".NET desktop build tools") rồi chạy lại, hoặc kiểm tra mạng rồi chạy lại.
The C# compiler is missing and HomeHours.exe ${version} could not be downloaded from GitHub: ${error.message}
Install the free Build Tools for Visual Studio (choose ".NET desktop build tools") and run this again, or check your connection and run it again.
https://visualstudio.microsoft.com/downloads/#build-tools-for-visual-studio-2022`);
    process.exit(1);
  }
} else if (built !== 0) { // the compiler is there but the source did not compile
  console.error('\nMã nguồn không biên dịch được. Xem lỗi phía trên.\nThe source did not compile. See the error above.');
  process.exit(1);
}

step('Kiểm tra tài khoản Cloudflare... Checking the Cloudflare account...');
if (/not authenticated/i.test(wrangler(['whoami']))) wrangler(['login'], { show: true });
const account = process.env.CLOUDFLARE_ACCOUNT_ID ?? JSON.parse(wrangler(['whoami', '--json'])).accounts[0].id; // with several, wrangler itself asks for this variable

const config = readFileSync('wrangler.toml', 'utf8');
if (config.includes('database_id = "local"')) {
  step('Tạo cơ sở dữ liệu... Creating the database...');
  // There is one already when this is a fresh copy of HomeHours, downloaded to update by hand. The family's data is in it.
  const existing = JSON.parse(wrangler(['d1', 'list', '--json'])).find(({ name }) => name === 'homehours');
  const id = existing?.uuid ?? /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/.exec(wrangler(['d1', 'create', 'homehours']))[0];
  writeFileSync('wrangler.toml', config.replace('database_id = "local"', `database_id = "${id}"`));
}
wrangler(['d1', 'execute', 'homehours', '--remote', '--yes', '--file', 'schema.sql']);

step('Đưa máy chủ lên... Uploading the server...');
const hash = createHash('sha256').update(readFileSync('public/HomeHours.exe')).digest('hex');
const address = /https:\/\/[\w.-]+\.workers\.dev/.exec(wrangler(['deploy', '--var', `AGENT_VERSION:${version}`, '--var', `AGENT_HASH:${hash}`, '--var', `ACCOUNT:${account}`]))[0];

const secrets = wrangler(['secret', 'list']);
if (!secrets.includes('BOT_TOKEN')) {
  step('Dán token mà @BotFather đưa, rồi bấm Enter. Token đi thẳng tới Cloudflare, không lưu trên máy này.\nPaste the token from @BotFather, then press Enter. It goes straight to Cloudflare and is not stored on this PC.');
  wrangler(['secret', 'put', 'BOT_TOKEN'], { show: true });
}
if (!secrets.includes('UPDATE_TOKEN')) askForUpdateKey('');

step('Nối bot với máy chủ... Connecting the bot...');
let claim, answer;
do {
  // New ones every time: nothing has to be kept on this PC.
  claim = randomBytes(16).toString('hex');
  wrangler(['secret', 'bulk'], { input: JSON.stringify({ CLAIM: claim, HOOK_SECRET: randomBytes(24).toString('hex') }) });
  answer = null;
  for (let attempt = 0; attempt < 10 && (!answer?.bot || answer.updates === false); attempt++) { // new secrets need a few seconds to arrive everywhere
    await new Promise((resolve) => setTimeout(resolve, 3000));
    answer = await fetch(`${address}/connect`, { method: 'POST', headers: { 'x-claim': claim } }).then((response) => response.json()).catch(() => null);
  }
  if (!answer?.bot) {
    console.error(answer?.error // the token is kept at Cloudflare by now, so this script would not ask for it again
      ? 'Telegram không nhận token này. Chạy "npx wrangler@4 secret put BOT_TOKEN" trong thư mục server để dán lại, rồi chạy lại "node deploy.mjs".\nTelegram did not accept this token. Run "npx wrangler@4 secret put BOT_TOKEN" in the server folder to paste it again, then run "node deploy.mjs" again.'
      : 'Máy chủ chưa trả lời. Chạy lại "node deploy.mjs" sau một phút.\nThe server has not answered yet. Run "node deploy.mjs" again in a minute.');
    process.exit(1);
  }
} while (answer.updates === false && askForUpdateKey('Cloudflare không nhận chìa khoá tự cập nhật đang có, cần tạo lại.\nCloudflare does not accept the update key it has, so a new one is needed.\n\n'));

const updates = answer.updates
  ? ['Tự cập nhật: đang bật. Có bản mới thì bot báo cho bạn.', 'Automatic updates: on. The bot tells you about each one.']
  : ['Tự cập nhật: chưa bật. Có bản mới thì bot nhắn cách cập nhật. Muốn bật, chạy lại file này.', 'Automatic updates: off. The bot tells you how to get each new version. To turn them on, run this again.'];
console.log(`\nXong. Máy chủ: ${address}\n${updates[0]}\nLần đầu tiên, bấm liên kết này trên điện thoại để nhận quyền quản lý:\n\nDone. The server: ${address}\n${updates[1]}\nThe first time, open this link on your phone to become the manager:\n\n    https://t.me/${answer.bot}?start=${claim}\n`);

// With this key the server can replace its own code when a release comes out, see src/update.js.
// "choice" is a part of Windows. Reading the keyboard in here instead would take keystrokes away from wrangler, which asks for the key itself.
function askForUpdateKey(problem) {
  step(`${problem}Tự cập nhật (nên bật): bot, trang quản lý và máy của con tự lên bản mới, bạn không phải chạy lại file này.
Cần một chìa khoá Cloudflare. Nó chỉ sửa được Worker trong tài khoản của bạn, đi thẳng tới Cloudflare và không lưu trên máy này.
  1) Bấm C: trình duyệt mở trang tạo khoá, mọi thứ đã điền sẵn.
  2) Cuối trang bấm "Review token", rồi "Create token", rồi chép khoá.
  3) Quay lại đây, dán vào rồi bấm Enter.
Bấm K để bỏ qua. Khi có bản mới, bot sẽ nhắn cách cập nhật bằng tay.

Automatic updates (recommended): the bot, the web page and your child's PC move to new versions by themselves, without running this again.
They need a Cloudflare key. It can only change Workers in your own account, goes straight to Cloudflare and is not stored on this PC.
  1) Press C: the browser opens the page that creates the key, everything is filled in.
  2) At the bottom click "Review token", then "Create token", then copy the key.
  3) Come back here, paste it and press Enter.
Press K to skip. The bot then tells you how to get each new version by hand.`);
  if (spawnSync('choice', ['/c', 'CK', '/n'], { stdio: 'inherit' }).status !== 1) return false;
  const page = `https://dash.cloudflare.com/?to=/:account/api-tokens&permissionGroupKeys=${encodeURIComponent('[{"key":"workers_scripts","type":"edit"}]')}&name=HomeHours`;
  spawnSync('rundll32', ['url.dll,FileProtocolHandler', page]);
  console.log(`Trình duyệt không tự mở? Mở trang này · Browser did not open? Open this page:\n${page}\n`);
  wrangler(['secret', 'put', 'UPDATE_TOKEN'], { show: true });
  return true;
}
