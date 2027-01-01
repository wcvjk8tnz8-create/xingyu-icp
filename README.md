# 星屿备案 · Xingyu Index

一个独立的、非官方的个人网站纪念编号系统。参考趣味备案的产品方向，使用原创界面，不是 `icp.gov.moe` 的镜像、关联机构或政府服务。

> **本站编号不能替代工信部 ICP 备案、公安备案、经营许可或其他法律手续。**

## 功能

- **8 位自主选号**：`20270000–20279999`，分表 0–9，分表按钮在号码表下方。每表 1,000 个号码，分页显示 100 个，支持输入三位尾号快速选择。
- 填写网站网址、网站名称、**站长名称**和介绍；创建申请后号码立即占用，不与他人重复。浏览时单纯选中不会预留号码。
- 创建申请后即可复制本站悬挂代码，放到自己网站，再点击「已挂好，提交审核」。**不再要求 DNS 验证，不自动抓取网站。**
- 管理员人工打开网站查看代码，勾选确认后通过或填写原因驳回。只有通过的记录公开；被驳回可以挂好代码再提交，删除未通过申请会释放号码。
- 编号详情页为 `/<8位号码>.html`，支持直接访问；首页支持域名、站点名称与编号查询。
- 邮箱/昵称/密码注册登录，私有控制台；空数据库第一个成功注册者自动为管理员，后续为普通用户。
- **Cloudflare Workers + D1 + Static Assets**，不再部署到 Pages。用户、哈希会话、申请、审核状态均存在 D1，**不需要 KV**，没有虚构的示例备案。
- **TypeScript 前后端**：`src/index.ts` 是 Worker 入口，`src/api.ts` 实现接口，`src/types.ts` 定义类型，`src/client/app.ts` 编译成浏览器可执行的 `public/app.js`；两份严格 `tsconfig` 分开检查 Worker 与 DOM。

## GitHub Actions 自动部署 Workers（推荐）

已配置 [`.github/workflows/ci.yml`](.github/workflows/ci.yml)：

- 推送 `main` → 安装依赖 → **TypeScript 严格类型检查** → 全部测试 → 构建 → Worker dry-run 打包 → 部署正式 Worker。
- Pull Request **仅测试，不读取部署凭据、不部署**。
- 支持 **Actions → Test and Deploy Workers → Run workflow** 手动发布 `main`，添加 Secrets 后不必再改代码。
- 正式部署串行运行，不中途取消；旧提交不会在更新提交后重新覆盖生产。

### 只需配置一次的 3 个 Secrets

在仓库 [Settings → Secrets and variables → Actions](https://github.com/wcvjk8tnz8-create/xingyu-icp/settings/secrets/actions) → **New repository secret** 添加：

| Secret 名称（必须完全一致） | 内容 |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Cloudflare API Token，使用 **Edit Cloudflare Workers** 模板，仅授权目标账户 |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 账户 ID，32 位十六进制；不是 Zone ID |
| `D1_DATABASE_ID` | 已创建 D1 数据库的 UUID；不是数据库名称 |

不要把 Token 发到聊天或写进仓库。账号 ID、数据库 ID 也可统一放在 Secrets。无需为 GitHub Actions 设置 `NODE_VERSION`（已在工作流固定为 `22.23.5`），不需要 KV Secret 或第三方 Action。配置脚本会把 D1 ID 写入 runner 的临时检出配置，**不会提交回 GitHub**。

**首次部署之前**，先创建并初始化 D1：执行下方的 `0001.sql`、`0002.sql`；已经初始化的不要重复执行。自动部署 **只发布 Worker 与静态资源，不自动运行数据库迁移**，避免对手动初始化的旧库重复重建表。以后新增迁移需先审核、备份，再单独执行。

如果 Secrets 未配置或格式不正确，工作流会明确显示 **未部署**、列出缺少的 Secret 名称，并跳过部署 job；测试仍可正常通过。添加 Secrets 后手动 Run workflow 或推送 main，即可触发实际部署。若设置了审批规则，也需要批准 GitHub 要求的运行。

Worker 名称由 `wrangler.jsonc` 的 `name` 决定，默认 `xingyu-icp`。通过 GitHub Actions 部署不需要额外连接 Cloudflare Workers Builds；若以前连接过 Builds，请关闭其自动构建，避免同一次推送部署两次。

## Cloudflare Workers 控制台部署（备选）

### 1. 创建并初始化 D1

在 Cloudflare **Storage & Databases → D1** 创建 `xingyu-icp-db`，复制数据库 ID。使用 D1 Console 时按顺序执行：

1. [`migrations/0001.sql`](migrations/0001.sql)：账号与旧表基础结构。
2. [`migrations/0002.sql`](migrations/0002.sql)：选号、站长资料、挂码人工审核结构。**新部署必须执行两份，不能只执行 0001。**

旧版已经执行 0001 的数据库只需要执行 0002；迁移会保存账号、会话、已有站点和审核状态，把旧 `id=1` 映射为 `20270000`、`id=2` 映射为 `20270001`，旧站长名称取账号昵称。超过 10,000 的旧站点 ID 无法映射，会拒绝迁移而不是静默丢数据；迁移前请备份。旧版悬挂链接需更换为新的八位编号链接。

推荐使用下面的 `npm run db:migrate` 由 Wrangler 记录迁移版本；若此前在 Console 手动执行迁移，请不要不加检查地重复执行重建表 SQL。

### 2. 从 GitHub 创建 Worker

Cloudflare **Workers & Pages → Create application → Import a repository / Connect to Git**，选择 `wcvjk8tnz8-create/xingyu-icp`，创建 **Workers** 项目，不是 Pages。

| 设置 | 值 |
| --- | --- |
| Worker name | `xingyu-icp`（若改名也要改 `wrangler.jsonc` 的 `name`） |
| Production branch | `main` |
| Root directory | 留空 |
| Build command | `npm run build` |
| Deploy command | `npm run deploy` |
| Build environment | `NODE_VERSION=22.23.5`；`D1_DATABASE_ID=你刚创建的数据库ID` |

`D1_DATABASE_ID` 是资源标识，不是 API 密钥。**这项必须放在 Settings → Build → Build variables and secrets（构建变量）**；Worker 运行时的 Variables and Secrets 或已经正确添加的 `DB` 绑定，不会自动注入到构建进程。GitHub Actions 的 Repository Secrets 也不会自动同步到 Cloudflare Builds。

**Deploy command 必须是 `npm run deploy`，不要保留默认 `npx wrangler deploy` 或 `npx wrangler versions upload`。**配置脚本先在 Wrangler 启动之前把真实 ID 写入仓库配置，再上传。`npm run build` 也会在构建变量存在时提前应用 ID；Wrangler 的上传前检查会阻止残留全零 ID，不会拿错误占位去发布。若不想设置构建变量，也可以把 `wrangler.jsonc` 的 `database_id` 直接改为真实 ID。

如果日志仍显示 `DB references database '00000000-0000-0000-0000-000000000000'`，含义是**此次上传没有用到你的真实 D1 配置**，不是要求删除或重新创建数据库。检查当前构建是否来自最新 `main`，以及部署命令和变量所处的位置后，重新构建最新提交。

Cloudflare Git 集成所需构建授权由你在控制台提供，不要把 API 密钥提交仓库。

配置会建立 D1 绑定 **`DB`** 和静态资源绑定 **`ASSETS`**。`src/index.ts` 是 Worker 入口，`public` 是静态资源目录；**Workers 不填写 Pages 的 output directory 或 preset。**`/`、`/api/*` 和 `/2027*.html` 先走 Worker，其他静态文件直接由 Static Assets 返回。首页显式从 `ASSETS` 读取 `/index.html`，并返回 `text/html; charset=utf-8`；编号页仍保留精确的 `.html` 地址。无需 KV/R2，也无需外部服务。

若网站已建立绑定但提示数据库结构问题，请确认迁移 0002 已执行。使用自定义域名后，申请者复制的悬挂链接会自动采用访问网站的真实域名。

生产与预览应分开数据库，不要让不可信分支访问生产数据库。更新源码并重新部署才会更新服务，迁移不会由 HTTP 请求自动执行。

### 3. 首位注册用户自动成为管理员

**全新空数据库中，第一个成功注册的用户自动成为管理员**，注册后即可进入「审核台」，无需手动执行 SQL。后续注册用户都是普通用户。角色在用户插入的同一条 SQL 中决定，并与会话写入放在一个 D1 事务中，因此并发注册不会同时产生多个首位管理员，失败的注册也不会占用名额。

> 部署完成后，请先注册自己的账号，再公开站点地址。此规则没有邮箱验证或指定站长邮箱保护；任何人如果先完成注册，就会获得首位管理员权限。

**若旧版数据库已经有账号：**更新代码不会擅自更改已有账号权限。若尚未设置管理员，可在 D1 Console 执行以下一次性 SQL，把最先注册的用户设为管理员（已有管理员则不修改）：

```sql
UPDATE users SET is_admin = 1
WHERE id = (SELECT MIN(id) FROM users)
  AND NOT EXISTS (SELECT 1 FROM users WHERE is_admin = 1);
```

刷新页面或重新登录后可进入「审核台」。仍支持站长通过 D1 显式为指定账号设置 `is_admin`；不会因为现有管理员被撤销就把下一位注册用户自动提升为管理员。

## 申请与人工审核

1. 申请者从下方 0–9 分表选择空号码，填写网站网址、网站名称、站长名称并创建申请。
2. 复制申请记录提供的代码，添加到申请网站，确保访客能看到。示例（换成你自己的站点域名和选定号码）：

```html
<a href="https://你的备案站域名/20271234.html" target="_blank" rel="noopener noreferrer">星屿ICP备20271234号</a>
```

3. 挂好后点击「已挂好，提交审核」。这一步只是提交，不是假装系统已验证代码。
4. 你登录管理员账号进入审核台，**亲自打开申请网址**，查看悬挂链接的号码和指向是否正确，勾选人工确认后通过，或者填写明确原因驳回。
5. 通过后号码页公开；通过前 `/<号码>.html` 只显示暂无公开记录，不泄露申请资料。挂码要求在审核前完成，因此创建后就能复制代码。

本站不会自动抓取申请网站或运行其代码，也不要求 DNS 记录。人工确认不代表所有权的技术验证或网站安全保证。

## 本地开发与检查

要求 Node.js **22.19+**。

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```

`npm run dev` 在 `http://localhost:8788` 启动静态页面和真实接口，使用 Node 内置 SQLite 创建 `local.sqlite`，不需要 Cloudflare 账号。此服务仅用于开发，不是生产运行方式或完整的 Cloudflare 运行时仿真。可通过 `PORT` 与 `LOCAL_DB` 调整端口和本地数据库路径，数据库不会提交到 Git。

本地测试／开发先把同一份 TypeScript Worker 编译到未提交的 `.cache/worker`，避免依赖 Node 是否内置 TS 支持，也避免每个测试进程重复加载编译器。此缓存准备只做 emit；**`npm run typecheck`、`npm run build` 和 Actions 始终分别执行严格类型检查**，生产由 Wrangler 编译 `src/index.ts`，不会部署缓存或保留另一份 JS 后端。

也可以在支持 workerd 的常规电脑上运行：

```sh
npm run db:migrate:local
npm run dev:workers
```

通过 Wrangler 管理远端 D1 或部署时，先在 `wrangler.jsonc` 填入实际 D1 ID（或设置 `D1_DATABASE_ID`）：

```sh
npx wrangler login
npm run db:migrate
npm run deploy
```

`npm run deploy:check` 只做 dry-run 打包，不部署、不修改云端资源。GitHub CI 会自动运行全部测试、构建和 Worker dry-run。

## 故障排查

### Safari 打开首页出现下载提示

旧配置使用 `html_handling: "none"` 却把 `/` 原样交给 Static Assets，因此 `/index.html` 正常但 `/` 可能返回无 Content-Type 的空 404，被 Safari 当作下载。TypeScript 版本已修正：根路由先走 Worker、显式读取 `index.html`、返回 HTML Content-Type、移除附件下载响应头。请部署最新提交后刷新；不要仅修改浏览器缓存或把 TS 源码作为静态文件上传。

### 页面显示了，但号码表／申请接口 500

先打开 **`/api/health`**，它只读取数据库连接和表字段元数据，不读取用户资料、写数据或自动迁移：

- `database: "missing"`：缺少 D1 绑定，检查 `DB`。
- `schema: "empty"`：数据库未初始化，依次执行 `0001.sql`、`0002.sql`。
- `schema: "outdated"`：有旧版或不完整表结构；先检查当前字段与已执行的迁移，确认缺少 `0002` 后再执行，**不要重复执行已完成的重建迁移或清空数据库**。
- `database: "unavailable"`：D1 绑定／服务查询失败，检查 Cloudflare 日志与绑定。
- `ok: true, schema: "current"`：基本结构准备好，再查看具体接口的错误。

线上 API 失败和首页路由是两件事；重新部署修复首页不会替你初始化数据库。旧库升级前先备份，现有账号／会话／申请可保留。`public/app.js` 是构建生成文件，修改前端请改 `src/client/app.ts`，再执行 build。

## 安全与当前边界

- 密码使用随机盐和 PBKDF2，不保存明文密码；会话令牌只通过 HttpOnly Cookie 返回，数据库存其散列。
- HTTPS 上 Cookie 使用 Secure 和 SameSite；写接口做同源校验，查询使用 SQL 参数绑定。
- 私有接口检查登录与所有权；公开接口不暴露账号邮箱和待挂码/待审/驳回资料；公开编号占用状态不包含申请者身份。
- 号码和域名由 D1 唯一约束防止重复；待审核申请占用号码，不设自动过期。管理员只能人工确认挂码，不能自动证明域名所有权。
- 当前版本**不进行邮箱验证，也不提供密码找回**，注册页会明确提示；请勿复用重要账户密码。
- 当前版本适合小型站点，不提供用户自助编辑已通过记录、付费选靓号、邮件通知或自动内容审查。
- 对外运营时，建议在 Cloudflare 加上 WAF/速率限制，并补充站点运营方联系方式与实际隐私政策；自行审核违法、侵权及冒用站点。

Cloudflare 文档：[Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) · [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) · [D1 迁移](https://developers.cloudflare.com/d1/reference/migrations/)。
