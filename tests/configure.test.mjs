import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const EMPTY = '00000000-0000-0000-0000-000000000000';
const VALID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'; // synthetic, not a real resource
function run(args = [], changes = {}, id = EMPTY) {
  const dir = mkdtempSync(join(tmpdir(), 'xingyu-config-'));
  mkdirSync(join(dir, 'scripts'));
  copyFileSync('scripts/configure.mjs', join(dir, 'scripts/configure.mjs'));
  const config = JSON.stringify({ name: 'xingyu-icp', d1_databases: [{ binding: 'DB', database_name: 'xingyu-icp-db', database_id: id }] }, null, 2) + '\n';
  writeFileSync(join(dir, 'wrangler.jsonc'), config);
  const env = { ...process.env };
  for (const name of ['D1_DATABASE_ID', 'XINGYU_DRY_RUN', 'WRANGLER_COMMAND', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) delete env[name];
  Object.assign(env, changes);
  try {
    const result = spawnSync(process.execPath, [join(dir, 'scripts/configure.mjs'), ...args], { cwd: dir, env, encoding: 'utf8', timeout: 10000 });
    const after = readFileSync(join(dir, 'wrangler.jsonc'), 'utf8');
    const text = (result.stdout || '') + (result.stderr || '');
    for (const value of [EMPTY, VALID, changes.D1_DATABASE_ID, changes.CLOUDFLARE_API_TOKEN].filter(Boolean)) assert.equal(text.includes(value), false);
    return { status: result.status, text, same: after === config, id: JSON.parse(after).d1_databases[0].database_id };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('CI 普通构建无 D1 凭据仍可检查，不能伪称配置完成或改资源', () => {
  const r = run(['--if-set']);
  assert.equal(r.status, 0); assert.equal(r.same, true); assert.equal(r.id, EMPTY);
  assert.match(r.text, /仅构建/); assert.equal(r.text.includes('绑定 DB 已配置'), false);
});
test('构建阶段已设置的 D1 ID 写入上传配置，空白被去掉且不输出值', () => {
  const r = run(['--if-set'], { D1_DATABASE_ID: ' ' + VALID + '\n', CLOUDFLARE_API_TOKEN: 'fake-secret-for-test' });
  assert.equal(r.status, 0); assert.equal(r.id, VALID); assert.equal(r.same, false);
});
test('npm 部署直接应用构建变量，手工真实配置也可不重写', () => {
  const supplied = run([], { D1_DATABASE_ID: VALID }); assert.equal(supplied.status, 0); assert.equal(supplied.id, VALID);
  const manual = run([], {}, VALID); assert.equal(manual.status, 0); assert.equal(manual.same, true);
});
test('直接 npx 上传如果仍是占位 ID 则提前阻止并解释部署命令，而非误用运行时绑定', () => {
  const r = run(['--check'], { D1_DATABASE_ID: VALID });
  assert.equal(r.status, 1); assert.equal(r.same, true); assert.equal(r.id, EMPTY);
  assert.match(r.text, /Deploy command.*npm run deploy/);
  assert.match(r.text, /Build variables and secrets/); assert.match(r.text, /不要删除数据库/);
});
test('已准备的真实上传配置通过自定义构建检查，dry-run不改配置', () => {
  const ready = run(['--check'], {}, VALID); assert.equal(ready.status, 0); assert.equal(ready.same, true);
  const dry = run(['--check'], { XINGYU_DRY_RUN: '1' }); assert.equal(dry.status, 0); assert.equal(dry.same, true);
  assert.match(dry.text, /dry-run/);
});
test('显式设置无效 ID 不能被仅构建模式悄悄忽略，且不泄露其值', () => {
  for (const id of [EMPTY, 'not-a-database-id']) {
    const r = run(['--if-set'], { D1_DATABASE_ID: id });
    assert.equal(r.status, 1); assert.equal(r.same, true); assert.match(r.text, /D1_DATABASE_ID/);
  }
});
test('未知配置参数阻止执行，默认真实部署缺 ID 明确失败', () => {
  const unknown = run(['--unknown']); assert.equal(unknown.status, 1); assert.equal(unknown.same, true);
  const missing = run(); assert.equal(missing.status, 1); assert.equal(missing.same, true);
});
test('构建在 TypeScript 前应用配置，Wrangler 上传始终检查读入的绑定', () => {
  const build = readFileSync('scripts/build.mjs', 'utf8');
  assert.ok(build.indexOf("'scripts/configure.mjs', '--if-set'") < build.indexOf("'scripts/typecheck.mjs'"));
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  assert.equal(config.build.command, 'node scripts/configure.mjs --check');
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.equal(pkg.scripts.deploy, 'node scripts/configure.mjs && wrangler deploy');
  assert.ok(pkg.scripts['deploy:check'].includes('XINGYU_DRY_RUN=1'));
});

test('本地 wrangler dev 不要求生产 ID，但生产命令不允许占位值', () => {
  const local = run(['--check'], { WRANGLER_COMMAND: 'dev' });
  assert.equal(local.status, 0); assert.equal(local.same, true);
  for (const command of ['deploy', 'versions upload']) {
    const production = run(['--check'], { WRANGLER_COMMAND: command });
    assert.equal(production.status, 1); assert.equal(production.same, true);
  }
});
