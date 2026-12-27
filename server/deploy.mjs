// Puts the server on your own free Cloudflare account and connects the bot. Run it again after every change:
//     node deploy.mjs

import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

process.chdir(import.meta.dirname);
console.log(`HomeHours - dựng máy chủ (làm một lần, khoảng 10 phút)

Chuẩn bị 2 thứ, đều miễn phí:
  1) Tài khoản Cloudflare - lát nữa trình duyệt tự mở để bạn đăng nhập (chưa có thì bấm "Sign Up", không cần thẻ).
  2) Bot Telegram - mở @BotFather, nhắn /newbot, đặt tên; nó đưa một "token", lát nữa dán vào đây.

Cứ làm theo từng dòng hiện ra bên dưới. Không phải mở thêm file hay lệnh nào khác.`);
const step = (text) => console.log(`\n${text}`);
function wrangler(args, { input, show } = {}) {
  const result = spawnSync('npx', ['--yes', 'wrangler@4', ...args], { shell: true, encoding: 'utf8', input, stdio: show ? 'inherit' : [input ? 'pipe' : 'inherit', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
  if (result.status !== 0) { console.error(`${result.stdout ?? ''}${result.stderr ?? ''}`); process.exit(1); }
  return result.stdout ?? '';
}

if (!existsSync('public/HomeHours.exe')) {
  step('Tạo HomeHours.exe...');
  if (spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '..\\agent\\build.ps1'], { stdio: 'inherit' }).status !== 0) process.exit(1);
}

step('Kiểm tra tài khoản Cloudflare...');
if (/not authenticated/i.test(wrangler(['whoami']))) wrangler(['login'], { show: true });

const config = readFileSync('wrangler.toml', 'utf8');
if (config.includes('database_id = "local"')) {
  step('Tạo cơ sở dữ liệu...');
  const id = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/.exec(wrangler(['d1', 'create', 'homehours']))[0];
  writeFileSync('wrangler.toml', config.replace('database_id = "local"', `database_id = "${id}"`));
}
wrangler(['d1', 'execute', 'homehours', '--remote', '--yes', '--file', 'schema.sql']);

step('Đưa máy chủ lên...');
const version = /Version = "([\d.]+)"/.exec(readFileSync('../agent/src/Program.cs', 'utf8'))[1];
const hash = createHash('sha256').update(readFileSync('public/HomeHours.exe')).digest('hex');
const address = /https:\/\/[\w.-]+\.workers\.dev/.exec(wrangler(['deploy', '--var', `AGENT_VERSION:${version}`, '--var', `AGENT_HASH:${hash}`]))[0];

if (!wrangler(['secret', 'list']).includes('BOT_TOKEN')) {
  step('Dán token mà @BotFather đưa, rồi bấm Enter. Token đi thẳng tới Cloudflare, không lưu trên máy này.');
  wrangler(['secret', 'put', 'BOT_TOKEN'], { show: true });
}
// New ones every time: nothing has to be kept on this PC.
const claim = randomBytes(16).toString('hex');
wrangler(['secret', 'bulk'], { input: JSON.stringify({ CLAIM: claim, HOOK_SECRET: randomBytes(24).toString('hex') }) });

step('Nối bot với máy chủ...');
let answer;
for (let attempt = 0; attempt < 10 && !answer?.bot; attempt++) { // the new secrets need a few seconds to arrive everywhere
  await new Promise((resolve) => setTimeout(resolve, 3000));
  answer = await fetch(`${address}/connect`, { method: 'POST', headers: { 'x-claim': claim } }).then((response) => response.json()).catch(() => null);
}
if (!answer?.bot) { console.error(answer?.error ?? 'Máy chủ chưa trả lời. Chạy lại lệnh này sau một phút.'); process.exit(1); }
console.log(`\nXong. Máy chủ: ${address}\n\nLần đầu tiên, bấm liên kết này trên điện thoại để nhận quyền quản lý:\n\n    https://t.me/${answer.bot}?start=${claim}\n`);
