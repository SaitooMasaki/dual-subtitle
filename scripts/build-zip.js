'use strict';

// Chrome Web Store 提出用 ZIP を作る
//   npm run build            本番設定（LICENSE_ENV=production）でないと止まる
//   npm run build:sandbox    テスト用（sandbox のまま作る）
//
// Windows 標準の tar.exe（bsdtar）で ZIP を作る。Compress-Archive はパス区切りが「\」になるため使わない。

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const INCLUDE = ['manifest.json', 'src', 'styles', 'icons'];
// Git Bash の GNU tar は -a を無視して tar 形式で書くので、Windows 標準の bsdtar を明示して使う
const TAR = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');

function fail(message) {
  process.stderr.write(`❌ ${message}\n`);
  process.exit(1);
}

function log(message) {
  process.stdout.write(`${message}\n`);
}

let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
} catch (err) {
  fail(`manifest.json を読めません: ${err.message}`);
}
const version = manifest.version;
const outName = `dual-subtitle-v${version}.zip`;
const outFile = path.join(ROOT, outName);

// 本番用の設定になっているかチェック（sandbox や未設定の決済リンクのまま提出しない）
const configSource = fs.readFileSync(path.join(ROOT, 'src', 'licensing', 'license-config.js'), 'utf8');
const envMatch = configSource.match(/const LICENSE_ENV = '(\w+)'/);
const allowSandbox = process.argv.includes('--allow-sandbox');
if (!envMatch) fail('src/licensing/license-config.js の LICENSE_ENV を読み取れません。');
if (envMatch[1] !== 'production' && !allowSandbox) {
  fail(`LICENSE_ENV が '${envMatch[1]}' です。提出用 ZIP は 'production' にしてから作ってください（テスト用は --allow-sandbox）。`);
}
const activeBlock = configSource.slice(configSource.indexOf(`${envMatch[1]}: {`));
const activeBlockEnd = activeBlock.indexOf('\n    }');
if (/REPLACE_/.test(activeBlock.slice(0, activeBlockEnd))) {
  fail(`license-config.js の ${envMatch[1]} に REPLACE_ の値が残っています。`);
}

// popup の表示バージョンは manifest から読むので、ここでは manifest だけ確認する
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
if (pkg.version !== version) fail(`package.json (${pkg.version}) と manifest.json (${version}) のバージョンが違います。`);

if (fs.existsSync(outFile)) fs.unlinkSync(outFile);

try {
  execFileSync(TAR, ['-a', '-c', '-f', outName, ...INCLUDE], { cwd: ROOT, stdio: 'inherit' });
} catch (err) {
  fail(`ZIP 生成に失敗しました: ${err.message}`);
}
if (!fs.existsSync(outFile)) fail('ZIP ファイルが生成されませんでした。');
// 先頭が ZIP のシグネチャ（PK\x03\x04）であることを確認する
const head = Buffer.alloc(4);
const fd = fs.openSync(outFile, 'r');
fs.readSync(fd, head, 0, 4, 0);
fs.closeSync(fd);
if (head.readUInt32LE(0) !== 0x04034b50) fail('生成されたファイルが ZIP 形式ではありません。');

// 内容確認（パス区切りが / であること、manifest がルートにあること）
const list = execFileSync(TAR, ['-t', '-f', outName], { cwd: ROOT, encoding: 'utf8' })
  .split(/\r?\n/).map((f) => f.trim()).filter(Boolean);
const files = list.filter((f) => !f.endsWith('/'));
if (files.some((f) => f.includes(String.fromCharCode(92)))) fail('ZIP 内のパス区切りにバックスラッシュが含まれています。');
if (!files.includes('manifest.json')) fail('ZIP のルートに manifest.json がありません。');

const size = (fs.statSync(outFile).size / 1024).toFixed(1);
log(`✅ 生成完了: ${outName} (${size} KB, ${files.length} ファイル, LICENSE_ENV=${envMatch[1]})`);
files.forEach((f) => log(`   ${f}`));
