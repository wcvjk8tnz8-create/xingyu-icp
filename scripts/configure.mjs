// Configure BEFORE Wrangler reads the file; runtime dashboard bindings are not build env vars.
// Never print IDs, API tokens, or change a remote database.
import { readFileSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
if (args.length > 1 || (args.length && !['--if-set', '--check'].includes(args[0]))) {
  throw new Error('用法：node scripts/configure.mjs [--if-set|--check]');
}
const path = new URL('../wrangler.jsonc', import.meta.url);
const config = JSON.parse(readFileSync(path, 'utf8').replace(/^\s*\/\/.*$/gm, ''));
const database = config.d1_databases?.find(item => item.binding === 'DB');
if (!database) throw new Error('wrangler.jsonc 中缺少 DB 绑定。');
const supplied = (process.env.D1_DATABASE_ID || '').trim();
const valid = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value) && value !== '00000000-0000-0000-0000-000000000000';
if (args[0] === '--check') {
  // A custom build starts AFTER Wrangler read its config. Only validate here; do not rewrite.
  if (process.env.XINGYU_DRY_RUN === '1' || process.env.WRANGLER_COMMAND === 'dev') {
    console.log('✓ 仅 dry-run 打包或本地开发，不发布也不修改 D1 配置。');
  } else if (valid(database.database_id)) {
    console.log('✓ 上传前 D1 配置检查通过。');
  } else {
    throw new Error('已停止上传：Wrangler 仍使用占位数据库 ID。Cloudflare 的 Deploy command 请改为 npm run deploy；Build command 设为 npm run build，并在 Settings → Build → Build variables and secrets 设置 D1_DATABASE_ID。运行时 DB 绑定不会自动替换仓库配置。不要删除数据库。');
  }
} else if (args[0] === '--if-set' && !supplied) {
  console.log('✓ 仅构建：没有构建期 D1_DATABASE_ID，保留仓库配置；正式上传前将再次检查。');
} else {
  const id = supplied || database.database_id;
  if (!valid(id)) {
    throw new Error('请设置 GitHub Actions Secret D1_DATABASE_ID，或 Cloudflare Settings → Build → Build variables and secrets 中的 D1_DATABASE_ID；也可修改 wrangler.jsonc 的 database_id。不要仅设置运行时变量或 DB 绑定。');
  }
  if (id !== database.database_id) {
    database.database_id = id;
    writeFileSync(path, JSON.stringify(config, null, 2) + '\n');
  }
  console.log('✓ Workers D1 绑定 DB 已配置，未打印数据库 ID。');
}
