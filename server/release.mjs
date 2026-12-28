// Gives a new version to every family that has HomeHours. First raise Version in agent/src/Program.cs, describe it in CHANGELOG.md, commit and push.
//     node release.mjs
// Their servers look for it every hour, check the signature and replace themselves; the children's PCs follow. More in docs/DESIGN.md.

import { spawnSync } from 'node:child_process';
import { createPrivateKey, generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pack } from './pack.mjs';
import { FILE, MAKER, fetchRelease, isNewer, newestVersion, openRelease } from './src/update.js';

process.chdir(import.meta.dirname);
const step = (text) => console.log(`\n${text}`);
const stop = (text) => { console.error(`\n${text}`); process.exit(1); };
function run(command, args, show) {
  const { status, stdout } = spawnSync(command, args, { encoding: 'utf8', stdio: ['ignore', show ? 'inherit' : 'pipe', 'inherit'] });
  if (status !== 0) stop(`Dừng lại, chưa phát hành gì. Stopped, nothing was released: ${command} ${args.join(' ')}`);
  return stdout?.trim();
}

const keyFile = join(homedir(), '.homehours', 'release.key');
if (!existsSync(keyFile)) {
  if (MAKER) stop(`Không thấy khoá ký: ${keyFile}\nChép lại từ bản sao bạn đã cất. Không có nó, máy chủ của các gia đình không nhận bản mới.\nThe signing key is missing. Put your copy of it back; without it no family's server accepts a release.`);
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  mkdirSync(dirname(keyFile), { recursive: true });
  writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { flag: 'wx' });
  writeFileSync('src/update.js', readFileSync('src/update.js', 'utf8').replace("MAKER = ''", `MAKER = '${publicKey.export({ format: 'jwk' }).x}'`));
  stop(`Đã tạo khoá ký: ${keyFile}
Cất thêm một bản ở chỗ khác (USB, trình quản lý mật khẩu). Mất nó thì không gửi được bản mới cho ai nữa; để lộ thì người khác gửi được thay bạn.
Giờ đưa src/update.js lên GitHub bằng hai lệnh dưới đây, rồi chạy lại "node release.mjs".

The signing key was created. Keep a second copy somewhere else: without it nobody gets a new version, and whoever has it can send one.
Now put src/update.js on GitHub with the two commands below, then run "node release.mjs" again.

    git commit -m "Signing key" src/update.js
    git push`);
}

const version = /Version = "([\d.]+)"/.exec(readFileSync('../agent/src/Program.cs', 'utf8'))[1];
const newest = await newestVersion();
if (newest && !isNewer(version, newest)) stop(`Bản ${newest} đã phát hành. Tăng Version trong agent/src/Program.cs trước.\n${newest} is out already. Raise Version in agent/src/Program.cs first.`);
const section = readFileSync('../CHANGELOG.md', 'utf8').split(/^## /m).find((part) => part.split(/\r?\n/)[0] === version);
if (!section) stop(`CHANGELOG.md chưa có mục "## ${version}". Bố mẹ đọc mục đó để biết có gì mới.\nCHANGELOG.md has no "## ${version}" yet. It is what parents read to see what is new.`);

// What families run has to be what everybody can read on GitHub.
if (run('git', ['status', '--porcelain'])) stop('Còn thay đổi chưa commit. There are changes that are not committed.');
run('git', ['fetch', '--quiet', 'origin', 'main']);
const commit = run('git', ['rev-parse', 'HEAD']);
if (commit !== run('git', ['rev-parse', 'FETCH_HEAD'])) stop('Chưa push lên GitHub, hoặc GitHub có bản mới hơn. This is not what GitHub has: push or pull first.');

step('Chạy test... Running the tests...');
const build = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '..\\agent\\build.ps1'];
run(process.execPath, ['--test', 'tests/*.test.js'], true);
run('powershell', [...build, '-Test'], true);
run('powershell', build, true);

step(`Đóng gói và ký bản ${version}... Packing and signing ${version}...`);
const file = pack(version, readFileSync('public/HomeHours.exe'), createPrivateKey(readFileSync(keyFile)));
await openRelease(file, version); // as the families do, with the half of the key that they have
const folder = mkdtempSync(join(tmpdir(), 'homehours-'));
writeFileSync(join(folder, FILE), file);
writeFileSync(join(folder, 'notes.md'), section.slice(version.length).trim());

step('Đưa lên GitHub... Publishing on GitHub...');
run('gh', ['release', 'create', `v${version}`, join(folder, FILE), '--target', commit, '--title', `HomeHours ${version}`, '--notes-file', join(folder, 'notes.md')], true);
// GitHub needs a minute or two before its "latest" address leads to a release that was just made.
for (let attempt = 0; await newestVersion() !== version; attempt++) {
  if (attempt === 30) stop(`Đã đăng, nhưng sau 5 phút GitHub vẫn chưa coi ${version} là bản mới nhất: xem trang Releases.\nPublished, but after 5 minutes GitHub still does not call ${version} the latest release: look at the Releases page.`);
  await new Promise((resolve) => setTimeout(resolve, 10000));
}
await fetchRelease(version);
console.log(`\nXong. Trong khoảng một giờ, máy chủ của các gia đình đã bật tự cập nhật sẽ lên bản ${version}, rồi tới máy của con. Nhà chưa bật thì bot nhắn cách cập nhật.
Done. Within about an hour the servers of families with automatic updates are on ${version}, and then the children's PCs. The other families' bots tell them how to update.`);
