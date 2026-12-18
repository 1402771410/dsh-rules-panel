# dsh-rules-panel · 规则要求与注意事项

> 面向后续维护者 / 协作者。所有条目来自 `client.js`、`rules.js`、`index.js`、`package.json` 与两份测试的实际断言，不是设想。
> 版本基线：`1.3.0` · DSH `0.3.0-rc.2` · Node ≥ 18 · MIT。

## 1. 定位（不可漂移）

- 它是 DSH 会话里的**原生页签**：注册在 `conversation.view`，`id: 'dsh-rules-panel'`，`order: 25`（排在对话 0、轨迹 10、上下文 20 之后）。
- **不是**输入框停靠栏、**不是**浮层、**不是**第二个应用：页面根部带 `data-conversation-composer-overlay` 标记，并且绝不注册 `conversation.input.dock`。
- 页面只在用户点开「规则」页签时挂载并读盘；切走即卸载，草稿丢弃。
- 不修改 DSH 源码、核心提示词或无关插件；不主动向模型注入内容，只读写原有的规则文件。

## 2. 客户端硬约束（测试锁死，改代码前先读）

`test/client.test.mjs` 的最后一条与 `test/rules.test.mjs` 的前两条会直接拒绝以下偏离：

| 约束 | 具体断言 |
| --- | --- |
| 槽位 | 源码必须含 `ctx.slots.inject('conversation.view', () => ctx.slots.register({`，且登记对象里 `id: 'dsh-rules-panel'`、`order: 25` |
| 禁停靠栏 | 源码不得出现 `ctx.slots.register('conversation.input.dock'` 或 `inject('conversation.input.dock'` |
| 根标记 | 根节点必须有 `'data-conversation-composer-overlay': ''` |
| 主题色 | `const CSS = \`…\`` 提取出的样式：长度 > 5000，且 `/#[0-9a-fA-F]{3,8}\b|\brgba?\(/` 必须为假——**禁止任何字面 hex / rgb / rgba**，只用 `--dsw-alias-*`、`--dsw-static-neutral-bluish-*`、`--dsh-composer-height` |
| 底部预留 | CSS 必须含 `padding-bottom: calc(var(--dsh-composer-height…`（给会话输入框留位） |
| 容器查询 | CSS 必须含 `@container rules-frame`（窄容器重排） |
| 双语文案 | `ctx.locale.register(NS, { zh, en })`，两份字典键集合完全一致；`locale/zh.json` 的 `meta.title` 为「规则面板」，`en` 为 `Rules panel` |
| 清单字段 | `pkg.name === '@local/dsh-rules-panel'`、`dsh.client.immediately === true`、`exports['./client'] === './client.js'`、`files` 含 `rules.js` |
| 页签标签 | `label: () => t('viewRules')`，且 `apply` 内先 `ctx.locale.bind(NS)` 再传（标签在组件外解析） |
| 会话驱动 | `useEffect(…void load(true)…, [sessionId])`——切会话必须重读 |

模块形态：`client.js` 是**无需构建的单文件源码**，以
`window.__ModuleLoader__.load({ id: '@local/dsh-rules-panel', factory(require) {…} })` 注册，只从模块表取 `react`，不导入 DSH 私有客户端包、不引 CDN / 外部字体。宿主侧只用 Node 标准库，**零第三方运行时依赖**。

## 3. 宿主侧安全与边界（`index.js`）

- RPC 通道固定 `/dsh-rules-panel`，经 `ctx.inject(['connection', 'webServer'], scope => scope.connection.rpc.handle(CHANNEL, handle))` 注册。
- **第一条检查是身份**：`peer?.principal?.kind !== 'owner'` 直接返回 `rules-panel/forbidden`（早于任何参数解析）；客户端只发 `list / save / create / delete`，未知方法回 `unsupported`。
- `sessionId` 必须匹配 `/^[A-Za-z0-9_-]{1,256}$/`。工作目录取自 `ctx.get('agents')?.get(id)` / `sessions`，再用 `workingDirectory` 投影，最后回退 `session.header.cwd`；取不到就 `session-not-found`。
- 客户端即使传了 `path`，宿主也不信任：每次磁盘操作前重新 `discover()`，`path` 必须命中 `catalog[scope].files` 的条目；创建只允许 `catalog[scope].creatable` 里的候选。
- `RuleError` 以 `{ ok: false, error: { code, message } }` 返回；未预期异常记日志后归一为 `rules-panel/io`。

## 4. 规则链语义（插件管理的那些 `AGENTS.md`）

| 范围 | 顺序 | 候选名 |
| --- | --- | --- |
| 全局 | `$DSH_HOME/AGENTS.md` → `$DSH_AGENTS_HOME/AGENTS.md`（默认 `~/.dsh`、`~/.agents`；同路径去重，Windows 比较时忽略大小写） | 仅 `AGENTS.md` |
| 项目 | 项目根 → 当前会话目录，**每级目录**内按序 | `AGENTS.md` → `CLAUDE.md` → `AGENTS.local.md` → `CLAUDE.local.md` |

- 项目根 = 从 `cwd` 向上第一个含 `.git` 的目录；一路找不到则根就是 `cwd` 本身（`projectRootMarked: false`）。
- 只列**实际存在**的候选（符号链接跟随 `stat` 判定为普通文件才算）；`creatable` 只在项目根给出缺失候选，全局给出缺失的用户根。
- 预算常量：`MAX_CHAIN_BYTES = 65536`（每链 64 KiB，超了面板给警告）、`MAX_SOURCE_BYTES = 1048576`（单文件 1 MiB，保存也按此拒绝）。
- 这些名字 / `.git` 标记对齐 `@deepseek-ai/dsh-agent-instructions` 的默认值。**若在 DSH 里改过 `instructionFileCandidates` / `localInstructionFileCandidates` / `projectRootMarkers`，必须同步 `rules.js` 顶部常量**（`RULE_NAMES`、`LOCAL_RULE_NAMES`、`ROOT_MARKERS`）。
- 只读判定优先级：符号链接 → `symlink`；>1 MiB → `too-large`；含 NUL 或非法 UTF-8 → `invalid-utf8`。只读条目**内容返回空串**（当前设计，测试依赖），UI 禁用编辑并说明原因。
- 写完文件不会重启会话或重载插件；模型何时采用新规则取决于 `dsh-agent-instructions` 的下一次基线 / 工具路径刷新。

## 5. 写入语义（`rules.js`，动之前先看断言）

- **save**：`scope` 只能 `global`/`project`；`path` 必须绝对路径且 ≤4096 字符；`revision` 必须是 64 位小写 hex；`content` 为无 NUL 的字符串且 ≤1 MiB。同路径写入经 `pendingWrites` 串行化，`listRules` 会先等队列排空。
- 保存流程：重新 `discover()` → 找到条目 → 只读则拒 → `entry.revision !== revision` 判冲突破 → `lstat` 必须仍是普通文件且非符号链接 → 再读一次磁盘做 SHA-256 复核 → 按原文件 EOL 还原（`\r\n` 或 `\n`）→ 原子替换。
- **原子替换**：同目录 `{filename}.{6字节随机hex}.tmp`，`open(temp, 'wx', mode)` 独占创建 → 写入 → 关闭 → `renameWithRetry`；仅对 `EACCES/EBUSY/EPERM` 重试，间隔 `[15, 30, 60, 120, 240, 480]` 毫秒；失败清理临时文件。保留原文件权限位（`mode & 0o777`，缺省 `0o644`）。不自动补换行、不改规则文本。
- **create**：只接受 `creatable` 候选；`mkdir(dirname, { recursive: true })` 后 `writeFile('', { flag: 'wx' })`——绝不覆盖已有文件，竞态 `EEXIST` 归一为 `already-exists`。
- **delete 是软删除**：改名到同目录 `{path}.deleted-{YYYYMMDDTHHMMSSZ}-{6位hex}.bak`；拒绝只读 / 符号链接；传了 `revision` 且不一致则 `conflict`。
- 错误码属于对外契约，前端按 code/message 显示：`bad-request`、`session-not-found`、`not-found`、`read-only`、`conflict`、`too-large`、`already-exists`、`invalid-target`、`forbidden`、`unsupported`、`io`、`transport`。

## 6. UI 约定（**v1.7.0 起编辑器工具栏重做**）

- **编辑器工具栏（v1.7.0）**：`renderEditorToolbar(file)` 在编辑态 `renderCodeView` 顶部渲染 `.dsh-rules-editorbar`（`role="toolbar"`），按钮都带 `data-editor-action`：
  - `heading`（`data-level` 1/2/3）→ `applyHeading(level)`：把光标所在行设为对应级别标题；一级不缩进；二级找光标上方最近且级别小于它的标题（父级），取其缩进 + 2 空格，无父级不缩进；三级同理；已有 `#..` 前缀会被剥掉重设。
  - `indent` → `indentCurrentLines()`：对选中的每一行（无选区则光标行）行首加 `INDENT = '  '`（两个半角空格）。空行缩进时 caret +2；文本行 caret 也 +2；多行选区逐行加（caret 末端 +2×行数）。不会在文字中间插空格。
  - `table` → `openTableDialog()` 开 `tableDialog`（`data-dsh-rules-table` 对话框；`data-table-input="rows"|"cols"` number 输入；`data-table-confirm` / `data-table-cancel`）；`confirmTableDialog()` 生成 Markdown 表：表头 `列1…列N`、`---` 分隔行、`rows-1` 个空数据行，`rows` clamp 1..50、`cols` 1..20；在光标处插入（必要时前后补换行），光标落在第一个表头单元格；取消不改文本。
  - `list`（`data-list` ordered/dash/dot）→ `applyList(kind)`：选中每一行加/替换列表标记；ordered 从 1 递增，dash 为 `- `，dot 为 `· `(U+00B7)；已有标记（`-`、`*`、`+`、todo、`1.`/`1)`、`·`、`•`）先剥掉再加新标记。多行选区每行都加。
  - 只读 / 阅读态不渲染工具栏。
- **智能退格（Backspace）**：`onEditorKeyDown` 处理无修饰键、无选区的 Backspace：空白行 → 删除该行并把光标放到下一行最左（`lineEnd < value.length` 时删除其换行；最后一行则删前面的换行合并到上一行尾）；有文字行且光标在行尾 → 光标移到 `lineStart + prevIndent`（`prevIndent` = 上一行前导空白长度，clamp 到本行长度）；再次退格（光标正处于该缩进列）→ 光标到下一行最左（`lineEnd + 1`）；其它位置默认删除一个字符。
- **回车（Enter，v1.8.0）**：`onEditorKeyDown` 处理无修饰键、无选区、光标在行尾的 Enter：
  - 列表行（`parseListLine` 解析 `^indent (digits[.)] | [-*+·•]) whitespace content`）：`content.trim() === ''`（空列表项）→ 清空整行并把光标放到 `lineStart`（列 0）；有文字 → 插入 `\n + indent + 下一标记`，有序数字 +1 并保留 `.` / `)` 分隔符，`-`/`·` 原字符，`*`/`+`/`•` 亦沿用原字符，光标落在标记之后。
  - 空白行：长度 0 → 普通换行（插入 `\n`，光标 `pos+1`）；只有空白字符（都来自刚继承的缩进）→ 清空该行空白、光标 `lineStart`。
  - 普通文字行：插入 `\n + 本行前导空白`，光标落在缩进之后。
  - 非行尾（`pos !== lineEnd`）、有选区、带修饰键的 Enter 一律不拦截，交浏览器默认。
- **caret 恢复**：`pendingCaret` ref 保存操作后的选区；`useEffect(..., [activeContent])` 在重渲染后对 areaRef 调 `focus/setSelectionRange`；`moveCaretTo(pos)` 用于不改变内容的纯光标移动。
- **版本更新**：右上角 `data-action="update-check"` 按钮 → `rpc('update-check')` → 返回 `{ current, latest, hasUpdate, released, notes, tag, page }`；对话框 `data-dsh-rules-update` 列出更新说明与 `data-update-install="<version>"` 按钮 → `rpc('update-install', { version })` → 成功后提示重启 DSH。错误码 `errUpdate*` 六种都在 `ERROR_KEYS` 与两份字典里。
- 阅读态是安全排版：原始 HTML 当文本、图片不自动加载（保留 Markdown 源）、链接仅 `http(s)` / `mailto`。折叠按标题层级成树，状态只在本次页签会话内（切文件保留，重开重置）。`Ctrl/Cmd+E` 切编辑/阅读，`Ctrl/Cmd+S` 保存，`Ctrl/Cmd+S/E` 写在 `aria-keyshortcuts`；**这两个组合键只在 textarea 聚焦时生效**（`onEditorKeyDown` 绑在编辑区上，事件不冒泡到别处），阅读态下按 `Ctrl/Cmd+E` 想切回编辑需先点「编辑」。编辑区里 `Tab` 插入两个空格并移动光标。分组折叠偏好存在 `localStorage` 键 `dsh-rules-panel:ui` 的 `collapsed`（编辑/阅读的 `mode` 也写进同一个键）。
- 左栏的分组折叠与「文件菜单」是同一套 `renderSidebar`；主区域是 `renderDoc`，单一卡片内含 `renderCodeView` / `renderReadView`。
- 短线文本无法完整展示时用自带的 `tools/shots.mjs` 重新出图，不要手改 PNG。

## 6.5 一键总结（v1.5.0，`summarize.js`）

- **入口**：仅项目范围、非只读文件在 `renderDoc` 的 `dochead-right` 显示 `data-action="summarize"` 按钮；全局文件与只读文件不显示。运行中卡片内显示 `data-summarize="running"` 进度条 + `data-action="summarize-cancel"` 取消按钮。
- **宿主**：`summarize.js` 的 `startSummarize(ctx, {sessionId, path, session, cwd})` 在模块级 `tasks` Map（key = `sessionId\0path`）里存 AbortController 与状态；RPC `summarize-start/status/cancel`，owner-only（走 index.js 的 peer 检查）。
- **数据来源**：`projectRootOf(cwd)` 找 `.git` 根；`walkRules` 读规则链；`collectProjectFiles` 采 README/package.json/代码文档样本（≤24 文件、跳 node_modules/.git/dist/test/docs 等）；`conversationDigest(session)` 从 `session.deriveMessages()` 取最近 24 条 user/assistant 文本。prompt 要求只输出 Markdown、中文、有依据、不含绝对路径/密钥。
- **模型**：`ctx.get('agentDefaultModel').currentSelection()` 拿 `{provider, model}` → `ctx.get('llm').prepareCall({provider, model, maxTokens:4096}, signal)` → `prepared.stream({...config, messages:[{role:'user',content:[{type:'text',text:prompt}],source:{kind:'dsh-rules-panel-summarize'}}], system, sessionId, purpose:'session-title', signal})`。**这是本机 DSH 0.3.0-rc.2 的契约**；升级 DSH 若 LLM 契约变了，先改这里。没有默认模型 → `rules-panel/summarize-no-model`。
- **后台与取消**：任务不受页面生命周期影响（状态在宿主模块）；`cancelSummarize` 调 `controller.abort()`。前端 `summarizePoll` 用 `setInterval` 每 1200ms 轮询 `summarize-status`，completed 时把 `content` 作为草稿 `editDraft(scope, file, content)` 并切到编辑态——**绝不直接写盘**，用户手动保存。同一 key 运行中重复 start 返回 `alreadyRunning:true`。
- **测试**：`test/summarize.test.mjs` 用假 llm/session，覆盖 prompt、清洗、后台完成、取消、失败与缺模型；`test/client.test.mjs` 用手动 interval pump（`loadPlugin` 的 `fireIntervals`）验证 project-only、进度条、结果填草稿。

## 7. 测试与验收关口

```bash
node --check update.js
node test/client.test.mjs     # 19 项：页签、字典、工作区/保存、分组折叠、删除、创建、编辑器工具栏（标题/缩进/表格/列表/退格/回车）、一键总结 UI、阅读折叠、源码约束、检查更新
node test/rules.test.mjs      # 9 项：清单、槽位、发现/创建/保存真实文件、冲突与只读、owner 权限、环境变量、软删除
node test/update.test.mjs     # 7 项：版本比较、多源 URL、检查更新、错误码、校验后原子写入、篡改拒绝、owner 权限
node test/summarize.test.mjs  # 5 项：prompt、输出清洗、后台完成、取消、失败与缺模型
node test/version.test.mjs    # 1 项：版本与 checksums 一致性
```

- 五个文件都用 `node:test`，但 **Windows 上必须逐文件 `node` 运行**：`node --test test/` 走目录发现会 EPERM。CI / 脚本里也别用目录模式。
- `test/update.test.mjs` 全程用假的 `fetchImpl` 喂内存文件映射（按 `sourceUrls()` 的三个 URL 匹配），不发真实网络请求，离线可跑。
- **更新源三路回退**（v1.4.3）：`sourceUrls(path, ref)` 依次给出 API / raw / jsDelivr 三个 URL。`readRemoteFile` 逐个尝试，第一个 `ok` 且能解析的胜出；API 分支读 base64 `content`，raw/CDN 读纯文本。顺序上 API 最权威无缓存（但匿名可能 403 限流），raw/CDN 兜底（可能有几分钟缓存，尤其 `main` 分支；固定 tag 的内容不变、无缓存问题）。
- **版本号显示**：`client.js` 顶部 `BUILTIN_VERSION` 常量在发版时由 `tools/publish.mjs` 自动写成 `package.json.version`（第 104 行附近），标题旁的徽标直接用它，所以版本号必定显示、不等 RPC。宿主 `index.js` 的 `version` RPC 只是精修兜底。挂载时还会静默 `update-check` 一次，按钮 `data-update-state` 反映 latest/available，文字随之变成"已是最新版本"或"有新版本 · 更新"。**改这两处文案要同步 `client.test.mjs` 的断言。**
- `client.test.mjs` 内置极简 React 替身（`createElement/useState/useRef/useEffect` + 手工重渲染），不需要装 React / jsdom / 浏览器。改组件 hooks 用法时先确认替身支持。`click` 只分派 `onClick`，不模拟焦点/selection；旧的回撤测试曾通过 `onChange({ target: { value } })` 喂文本，该测试已随按钮清除移除。
- **`tools/shots.mjs` 的 CSS 提取曾有个静默 bug**：原写法 `indexOf('\\n')` 从 `cssStart + 12` 开始找下一个反引号，而 `const CSS = \`` 后面紧跟换行、反引号与声明同一行——`cssStart + 12` 正好越过开头的 tick、下一个字符就是行内首个 tick？实测 `slice(cssStart+12, cssEnd)` 长度为 0，生成的 HTML 完全没有样式（截图退化成无样式页面）。现已改成按行定位 `const CSS = \`\\n` 与行首的收起反引号，并断言长度 > 5000。改 `shots.mjs` 或移动 `const CSS` 时留意这一点。
- 改任何渲染或 CSS 后，上面的静态断言必须仍过；截图用 `node tools/shots.mjs` 生成 `docs/shots/.src/*.html`，再用无头 Chrome 2× 截（尺寸见 README「开发与测试」），`.src/` 不入库。

## 8. 发布与仓库

- 远程：`https://github.com/1402771410/dsh-rules-panel`（public，`main`，MIT）。`package.json` 的 repository/homepage/bugs 与 README 的 clone 地址已是真实账号。
- 发布脚本：`node tools/publish.mjs --token=… --repo=dsh-rules-panel`（token 也可走 `GITHUB_TOKEN` 环境变量，**优先用环境变量**，别把 PAT 写在命令行或文件里）。流程：`GET /user` → 建仓（404 时 `POST /user/repos`）→ 逐文件 `git/blobs` → `git/trees`（路径相对仓库根）→ `git/commits`（已有 `main` 则挂父提交，非快进不强推）→ `git/refs`。当前 **27 个文件**（含本文件 `docs/REQUIREMENTS.md`、`CHANGELOG.md`、`version.json`、`update.js`、`summarize.js`、`test/update.test.mjs`、`test/summarize.test.mjs`、`test/version.test.mjs`）、一次提交；脚本自身也会被发布上去。v1.4 起脚本还会：发布前重算 `version.json.checksums`（校验 `version.json.version === package.json.version`，不一致 `exit 3`）、推完打 `v<version>` 标签并创建 GitHub Release（已存在则跳过）。
- `version.json` 是更新系统的唯一远端事实来源：`version`、`tag`、`released`、`notes[]`、`files[]`、`checksums{}`。**发新版本时必须同步改 `package.json.version` 与 `version.json.version`、更新 `files[]`（新增可更新文件要同时加进 `update.js` 的 `ALLOWED_FILES`）、重写 `notes[]`、并在 `CHANGELOG.md` 顶部加一节**；`checksums` 由 `publish.mjs` 自动填，不要手填。
- 排除规则：目录 `node_modules / .git / .src / _v12`；文件名 `*.bak`、`*.deleted-*`、`.DS_Store`。注意 `_v12/` 只是发布脚本跳过，`.gitignore` 里**没有**它——用 git 命令行提交时别 `git add -A` 把它带进去。
- 包里 `name` 是 `@local/dsh-rules-panel`（`private:false` 但带 `@local` 作用域，不适合直接发 npm）。若要改名，三处必须同步：`package.json` 的 `name`、`cordis.patch.yml` 里的 `name`、`client.js` 第 10 行 `window.__ModuleLoader__.load({ id: … })`；profile 的 `dsh.profile.bundles` 与 `dependencies` 也要跟着改。

- **升级后的自更新限制**：`update-install` 只写文件，不会重启宿主进程——客户端在已加载旧 `client.js` 的页面里发出更新，写完后必须"完全退出并重新打开 DSH"。更新清单只接受 `ALLOWED_FILES` 白名单路径，且 `files[]` 必须含 `package.json` 与 `client.js`；`checksums[file]` 必须是 64 位小写 hex，否则 `update-invalid`；任一文件 SHA-256 不匹配或 `package.json.version !== version.json.version` 时整批拒绝（先全部下载校验完毕后才开始写盘）。
- **`publish.mjs` 注意事项**：`GET /git/ref/tags/<tag>` 404 时用 `callAny('POST', ...)` 带 `{}` 体创建标签（GitHub 对空 body 的 POST 会 400/411）；创建 Release 用 `POST /releases`，已存在返回 422 时忽略。`version.json` 的 `checksums` 只覆盖 `files[]` 里列出的 12 个文件——`docs/`、`tools/`、`test/` 不在更新范围内，所以改了它们不用发版。**`tools/publish.mjs` 自身不在 `files[]` 里**，它只随仓库变更走。

## 9. 踩过的坑（务必记住）

1. **`engines.dsh` 是硬门槛，写错会静默消失**。当前运行 `0.3.0-rc.2`；`">=0.3.0"` 把它判为不满足（预发布版小于正式版），DSH 启动时整条 bundle 进 `skippedBundles`，界面无任何报错，工具条和面板一起没了。正确写法是 `"^0.3.0-rc.2"`。**升到 0.4.x 时会再次不兼容**，需改成 `^0.4.0`（以届时运行版本为准）；不要用版本豁免绕过去。
2. **两级缓存**：宿主侧改动要重启 DSH（本轮用 `plugin_manager set_bundle` 热重组为 `applied` 即可见 `fiberPhase: active`）；客户端 bundle 因 `immediately: true` 只在页面加载时注入，**宿主已 active 但页面仍不显示时先硬刷新（Ctrl+R / F5）**。
3. **排查入口**：`list_bundles` 看包是否被接受、`list_plugins` 看条目是否 `active`（被跳过时条目根本不存在）、`cordis_inspect` 的 `client/Slots.listSubTree` 看页签是否已注册；最直接的是用 `dsh-app-boot` 的 `loadProfile('dsh','desktop',<installAnchor>)` 读 `skippedBundles[].reason`。
4. **不要把密钥写进任何 `AGENTS.md`**。规则文件会被加载进模型上下文，`~/.dsh/AGENTS.md` 已在本次会话中出现过明文 GitHub PAT；该 PAT 也已随聊天/命令行暴露，应立即在 GitHub → Settings → Developer settings 吊销重签，并改用环境变量或凭据文件。
5. **README 与实现的出入**（本轮已把 README 两处修正：符号条行数、插入文本表；第 ③ 条改为版本范围说明）。仍要留意：文档里写的「两行按钮」指的是 14 个符号键，第三行是大纲、不是符号键；兼容表已改为直接声明 `engines.dsh` 的实际范围（`^0.3.0-rc.2` → 0.3.x，不含 0.4.x）。改文档时对着源码改，不要按文档改代码。
   - 更新后的 `test/rules.test.mjs` 第一条新增了版本门槛断言：`engines.dsh` 必须是 `^0.3.0-rc.N` 且不得含 `>=`。以后升级 DSH 改范围时要同步改这条正则，否则测试会红。
6. **只读文件显示为空**是现状而非 bug：symlink / 超 1 MiB / 非 UTF-8 三类文件 `content` 为空串且 `readOnly: true`，测试锁定了这个行为；要改成只读预览需同时改测试与 UI 提示。
7. **换行风格**：读出时统一为 `\n` 供编辑器显示，保存时若原文件含 `\r\n` 则整体转回 `\r\n`；不要「顺手」规范化用户文件。
8. **截图即文档**：四张 PNG 是真实组件输出，`docs/shots/.src/*.html` 是中间产物且被 `.gitignore` 排除；改了组件渲染却不重出图，README 图就与实现不符。
