# 规则面板 · dsh-rules-panel

`DSH 0.3.0-rc.2 实测` · `Node.js ≥ 18` · `MIT` · 无第三方运行时依赖

![规则面板：编辑态工作区](docs/shots/01-panel-edit.png)

DSH（DeepSeek Harness）会话视图里的原生「规则」页签，注册在 `conversation.view`（`order: 25`），与「对话」「轨迹」「上下文」并列。它把散落在全局和项目各层目录里的 `AGENTS.md` / `CLAUDE.md` 链收进一张可读可改的卡片：左栏按范围分组列出当前**实际生效**的文件，右栏编辑或预览，写完落回真实绝对路径。

## 为什么要它

- **规则散在多处**：全局 `$DSH_HOME/AGENTS.md`、`$DSH_AGENTS_HOME/AGENTS.md`，项目根到当前目录每一级的 `AGENTS.md`、`CLAUDE.md` 和 `*.local.md`。想知道「这次到底读了哪几份、按什么顺序」，平时只能靠记忆。
- **改规则要切编辑器**：切出去、找路径、改、回来，还会打断正在进行的会话。
- **看不到效果**：改完不知道排版对不对、层级合不合理。面板自带阅读态预览，标题层级和折叠效果当场可见。

面板不含任何内置规则文本：文件不存在就明确显示空白引导，绝不用模板覆盖你的内容。

## 截图

> 下面三张图由插件真实组件输出、按 DSH 真实主题变量（`--dsw-alias-*`）渲染后用无头 Chrome 截取，不是设计稿，也不是重画的示意图；测试夹具里的规则文件内容是举例。

### 1. 编辑态工作区

左栏分组 + 层级枝线 + 选中态；右栏卡头钉住文件身份、范围徽标、保存状态与「编辑 / 阅读」切换；带行号槽的编辑区，底部状态栏显示光标位置、行数、字数与保存状态。

![编辑态工作区](docs/shots/01-panel-edit.png)

### 2. 阅读态章节折叠

按 `#`~`######` 层级分节，点箭头收起该节内容，标题右侧标注「已折叠 N 项」。

![阅读态章节折叠](docs/shots/03-read-fold.png)

### 3. 新建项目规则

只列 DSH 加载器认的标准候选名，每个候选下面一行小字说明谁读、要不要入库。

![新建项目规则](docs/shots/04-create.png)

## 兼容性

| 项 | 状态 |
| --- | --- |
| DSH `0.3.0-rc.2` | **实测通过**：宿主 RPC、客户端插件契约、`conversation.view` 槽位、`--dsw-alias-*` 主题变量、`--dsh-composer-height` 底部预留均正常 |
| DSH 版本范围 | `package.json` 的 `engines.dsh` 是 `^0.3.0-rc.2`：接受 `0.3.0-rc.2` 起的 0.3.x，**不接受 0.4.x**。写 `>=0.3.0` 这类范围会把预发布版判成不满足，DSH 会静默跳过整条 bundle（面板整块消失，界面无报错）。升级 DSH 后若面板不见了，先把这里改成当时运行版本（带 `-rc.N` 后缀）的 `^` 范围 |
| DSH `< 0.3.0` | 不支持：页签槽位与客户端插件注入契约在更早版本不一致 |
| 平台 | Windows / macOS / Linux（全部路径经 `node:path`，无平台特定分支） |
| Node.js | ≥ 18（宿主侧只用标准库） |
| 浏览器 | 任何 DSH Web GUI 支持的现代浏览器；不加载外部字体与 CDN |

依赖的契约一共四个，升级 DSH 后若面板不显示，按这个顺序排查：

1. `package.json` 的 `dsh.bundle.patch` 指向 `cordis.patch.yml`，由 DSH 在启动时插入插件条目；
2. `dsh.client.inject` 声明注入 `@deepseek-ai/dsh-client-ui-conversation`；
3. 页签通过该包的视图槽位注册，`order: 25` 决定它排在「上下文」之后；
4. 样式只用 `--dsw-alias-*` / `--dsw-static-neutral-bluish-*` / `--dsh-composer-height`，没有硬编码颜色，浅色深色都跟随应用。

## 安装与启用

### 1. 取得源码

```bash
git clone https://github.com/1402771410/dsh-rules-panel.git
cd dsh-rules-panel
```

不需要构建，也没有安装步骤：`client.js` 与 `rules.js` 就是可直接运行的源码。

### 2. 装进 profile

DSH 的插件装在 profile 里（`$DSH_HOME/profiles/<profile>`，默认 profile 是 `desktop`）。下面用软链方式，改完源码即时生效，方便开发：

```bash
cd <DSH_HOME>/profiles/desktop
pnpm add link:<上一步克隆下来的绝对路径>
```

不想用 pnpm 也可以直接改 `package.json` 的 `dependencies` 再装：

```json
{
  "dependencies": {
    "@local/dsh-rules-panel": "link:/abs/path/to/dsh-rules-panel"
  }
}
```

### 3. 重启 DSH

插件条目由 `cordis.patch.yml` 在启动时插入，所以**必须重启 DSH**（不是刷新页面）：

```yaml
# cordis.patch.yml
- insert:
    - id: dsh-rules-panel
      name: '@local/dsh-rules-panel'
```

重启后打开任意会话，顶部页签行出现「规则」。宽度不够时它可能收进该行的「…」菜单——那是 DSH 自己的溢出行为。

## 使用方式

### 打开与切换

只有点击「规则」页签才会挂载页面并读盘；切回其他页签即卸载，草稿随之丢弃。左栏点文件切换，点组头折叠/展开范围分组（折叠状态记在本机 `localStorage`，下次打开保持）。

### 编辑与保存

- 输入即实时计字数，标签变「未保存」；`Ctrl/Cmd+S` 或「保存修改」写回真实绝对路径。
- 保存走同目录临时文件 + 独占写入 + 重命名原子替换，保留原文件的换行风格，不改变规则文本内容、不自动补换行。
- 「放弃修改」只恢复草稿，不动磁盘。
- 编辑冲突（文件在盘上已被改过）会拒绝覆盖并要求重新载入；只读、符号链接、超过 1 MiB 或非 UTF-8 的文件只展示不写入。
- `Ctrl/Cmd+E` 在编辑与阅读之间切换；只读文件会禁用「编辑」并说明原因。

### 编辑器工具栏（v1.7.0 重做）

编辑态卡片头部下方是一排工具按钮：**标题**（一级 / 二级 / 三级）、**块**（缩进 / 表格）、**列表**（有序列表 / 无序列表 / 点列表）。阅读态与只读文件不显示这一排按钮。

**标题快捷键**

- 点「一级标题 / 二级标题 / 三级标题」把光标所在行设为对应级别：已有标题标记会被替换，不会叠加。
- 二级标题默认比**光标上方最近的一级标题**缩进两个字符：上方有一级标题时结果是 `  ## 文本`；上方没有一级标题时顶格 `## 文本`。
- 三级标题比上方最近的所属标题再多缩进两个字符；一级标题不缩进。
- 添加位置就是光标所在行（上方那级标题之下）；空行会变成 `  ## ` 并等你在后面输入。

**缩进快捷键**

- 「缩进」对光标所在行（或选中的每一行）在行首加两个空格。
- 光标所在行没有文字（空行）：缩进两个字符，光标顺势向后移动两个字符。
- 行里有文字：无论光标停在行内哪个位置，都只缩进整行行首，**不会**在文字中间插入空格。
- 选中多行时逐行缩进。

**表格**

- 点「表格」弹出对话框，输入行数（包含表头行）与列数，确定后在光标处插入 Markdown 表格骨架：首行表头、第二行分隔行、其余为空数据行。
- 光标落在第一个表头单元格内；取消不改动文本。

**列表**

- 「有序列表」加 `1. `、`2. `、`3. `…（选中多行按行递增）；「无序列表」每行加 `- `；「点列表」每行加 `· `。
- 在光标所在行添加（无选区时），选中多行则每行都加；已有列表标记（`-`、`·`、`1.` 等）会被替换而不是叠加，缩进保持不变。

**键盘退格（Backspace）**

- 光标在空白行：按退格删掉这一行，光标落在下一行最左侧。
- 光标在有文字行的行尾：按退格，光标回撤到与上一行一样的缩进位置（上一行缩进几列就到第几列）。
- 紧接着再按一次：光标转移到下一行最左侧。
- 其它位置的退格仍是普通的删除一个字符。

### 版本更新（v1.4.0）

面板右上角有「**检查更新**」按钮（在「刷新」左边）。点击后宿主向本仓库读取 `version.json`，对话框显示当前版本 → 最新版本与更新说明：

- 已是最新：只显示"已是最新版本"。
- 有新版本：显示「更新说明」列表与「**立即更新到 vX.Y.Z**」。点击后宿主逐个下载清单内文件、核对每个文件的 SHA-256 与 `package.json` 的版本号，全部通过才写盘（同目录临时文件 + 原子替换；写入失败会把已替换的文件回滚）。成功后提示**完全退出并重新打开 DSH** 使新版本生效。
- 更新只允许写白名单中的文件（`client.js`、`index.js`、`rules.js`、`update.js`、`package.json`、`cordis.patch.yml`、`locale/*.json`、`icon.svg`、`README.md`、`LICENSE`、`CHANGELOG.md`、`version.json`），且下载地址固定为 `v<version>` 标签；不执行任何远端代码。
- RPC 方法 `update-check` / `update-install` 同样只接受 owner 身份（`principal.kind === 'owner'`），非 owner 得到 `rules-panel/forbidden`。
- 发版流程：改 `package.json` 的 `version` 与 `version.json` 的 `version` / `notes` / `files` → `node tools/publish.mjs --repo=dsh-rules-panel`（自动重算 `version.json` 的 `checksums`、推送、打 `v<version>` 标签并创建 GitHub Release）。

### 一键总结规则（项目范围，v1.5.0）

打开一个**项目**规则文件（全局文件没有这个按钮），卡片头部点「**一键总结**」：

- DSH 在后台扫描项目的 `README.md`、`package.json`、代码文件样本、现有规则文件，并读取**当前会话的历史对话**，让默认模型写一份 `AGENTS.md` 规则草稿。项目目标、技术栈、构建/测试命令、目录风格、用户在对话里反复强调的做法都会进入规则。
- **后台运行**：任务状态存在宿主进程里，关掉规则页签/浏览器窗口都不会中断。重新打开后再次点击同一个文件可看到进度或结果。
- **可取消**：运行中卡片顶部出现进度条与「取消总结」，点一下立即中止模型请求。
- **只生成草稿**：结果填进编辑器，标为「未保存」，由你检查、修改后再点「保存修改」才写盘；**不会自动覆盖**已有规则。同一个文件在总结进行中不会重复发起。
- 需要已在设置里选好默认模型；没有模型时给出提示而不是静默失败。RPC 方法 `summarize-start/status/cancel` 均为 owner-only。

### 阅读态

安全的本地排版预览，不是写入副本、也不向模型注入任何内容：支持标题、段落、粗体/斜体/删除线、行内与围栏代码、引用、有序/无序与任务列表、分隔线、表格，以及 `http(s)` / `mailto` 链接。原始 HTML 只当文本显示，不解析执行；图片不自动加载，只保留 Markdown 源文本，所以打开别人的规则文件不会被其中的链接或图片带走请求。

### 章节折叠与大纲

阅读态每个标题前多一个折叠箭头，点击收起该节下全部内容（含更深层小节），标题右侧显示「已折叠 N 项」；再点展开。标题节点本身（级别、文字、样式）不变。折叠状态只属于本次页签会话，切换文件仍保留，重新打开页签会重置。编辑态的章节大纲按钮已在 v1.6.0 随快捷按钮一起清除。

### 新建项目规则的四个选项

新建时列出的都是 DSH 加载器认的标准候选名，差别只在「谁读、什么时候读、要不要入库」：

| 选项 | 读取位置 | 是否入库 | 适用场景 |
| --- | --- | --- | --- |
| `AGENTS.md` | 项目根 → 当前会话目录，链上**每一级目录**都读 | 是，团队共享 | 通用的项目约定、构建命令、代码风格 |
| `CLAUDE.md` | 与 `AGENTS.md` 完全同一链、同一目录 | 是，团队共享 | 已用 Claude Code 的仓库，或需要给别的工具同一份说明。同一目录下与 `AGENTS.md` 忽略首尾空白后内容相同时只渲染一次，所以常见做法是软链或同步副本 |
| `AGENTS.local.md` | 与基础文件同目录，但在基础文件**之后**追加 | 否 | 本机个人覆盖：私有路径、临时开关。按惯例应写进 `.gitignore`；排在后面所以能收紧或覆盖前面的宽泛规则 |
| `CLAUDE.local.md` | 同上，本地覆盖层 | 否 | Claude Code 用户的同一套本机覆盖，与 `AGENTS.local.md` 等价 |

全局范围只有一个选项 `AGENTS.md`：先读 `$DSH_HOME/AGENTS.md`，再读 `$DSH_AGENTS_HOME/AGENTS.md`（默认 `~/.dsh/AGENTS.md`、`~/.agents/AGENTS.md`），两者都存在时按此顺序拼接；创建按钮会写进当前还缺的那个用户根目录。

### 删除是软删除

确认框会显示即将删除的绝对路径与备份名；确认后文件被改名成同目录的 `<原名>.deleted-<时间戳>-<随机>.bak`，加载链立刻看不到它，但随时可以手动改回原名恢复。只读、符号链接或版本已变化的文件拒绝删除。

## 规则来自哪里

- **全局**：`$DSH_HOME/AGENTS.md` → `$DSH_AGENTS_HOME/AGENTS.md`。
- **项目**：从会话工作目录向上找到第一个 `.git` 标记所在目录（没有标记就用会话目录），再从项目根依次读到会话目录，每级读 `AGENTS.md`、`CLAUDE.md`，以及本地覆盖 `AGENTS.local.md`、`CLAUDE.local.md`。只列当前加载链里实际存在的候选文件，嵌套目录的规则同样可编辑。
- **预算**：每条规则链 64 KiB（`MAX_CHAIN_BYTES=65536`），单文件读取上限 1 MiB。超出时加载器先省掉较宽泛的文件（项目根在前、当前目录在后），面板会在组内给出警告。

面板写文件本身不会重启会话、也不会重载任何插件。DSH 的 `dsh-agent-instructions` 在首次请求时读基线，并在文件工具触及规则文件后的后续请求里核对更新；所以新规则是否立刻被模型采用，以该加载器的下一次基线或工具路径刷新为准。

## 目录结构

```text
dsh-rules-panel/
├── index.js              # 宿主入口：注册 Connection RPC /dsh-rules-panel（仅 owner 可调用）
├── rules.js              # 宿主侧纯逻辑：扫描加载链、读写、原子保存、并发/版本校验
├── update.js             # 版本检查与自更新：读取 version.json、下载、SHA-256 校验、原子写入
├── summarize.js          # 一键总结：扫描项目文件+历史对话、调用默认模型、后台状态与取消
├── version.json          # 版本发布清单（version / tag / notes / files / checksums）
├── CHANGELOG.md          # 更新日志
├── client.js             # 客户端页面：React 组件 + 全部样式（自包含，无构建）
├── cordis.patch.yml      # bundle patch：启动时把插件条目插进 profile
├── locale/{zh,en}.json   # 文案
├── icon.svg
├── docs/shots/           # README 用的截图（.src/ 为渲染中间产物，不入库）
├── tools/shots.mjs       # 截图生成器：用真实组件输出 + 真实主题变量渲染 HTML
├── tools/publish.mjs     # 发布脚本：推送全部文件、重算 checksums、打 tag、建 Release
└── test/                 # client.test.mjs（渲染/交互）、rules.test.mjs（宿主逻辑）、update.test.mjs（更新）
```

## 开发与测试

```bash
node test/client.test.mjs     # 17 项：页签渲染、分组折叠、编辑器工具栏（标题/缩进/表格/列表/退格）、一键总结 UI、阅读折叠、创建、检查更新
node test/rules.test.mjs      # 9 项：加载链、预算、原子保存、冲突与只读保护、软删除、清单字段
node test/update.test.mjs     # 7 项：版本比较、多源 URL、检查更新、校验失败拒绝、原子写入、owner 权限
node test/summarize.test.mjs  # 5 项：prompt 构建、输出清洗、后台完成、取消、失败与缺模型
node test/version.test.mjs    # 1 项：version.json 与 package.json 一致、checksums 齐全
node --check client.js        # 语法校验
```

五个测试文件都用 `node:test` 自带的断言，但**请逐个文件直接 `node` 运行**：在 Windows 上用 `node --test test/` 走目录发现会碰到 EPERM（子进程权限），逐个文件跑没有这个问题。

`test/client.test.mjs` 里带一个极小的 React 替身（`createElement` / `useState` / `useRef` / `useEffect` + 手工重渲染），所以不需要装 React、jsdom 或浏览器就能断言真实组件输出。截图生成器复用同一套替身：

```bash
node tools/shots.mjs        # 生成 docs/shots/.src/*.html
```

再用无头 Chrome 出图（2x 缩放，窗口尺寸按页面对齐）：

```bash
chrome --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 \
  --window-size=1200,764 --virtual-time-budget=3000 \
  --screenshot=docs/shots/01-panel-edit.png \
  file:///abs/path/docs/shots/.src/01-panel-edit.html
```

其余页面窗口尺寸：`03-read-fold` 1200×764、`04-create` 1200×624。

## 设计与边界

- 宿主 `index.js` 注册 Connection RPC `/dsh-rules-panel`，只接受 `owner` 身份；客户端只调用 `list` / `save` / `create` / `delete`，**不发送任意目标路径**——路径每次由宿主从会话目录和规则候选名推导，保存与删除时重新核对存在性、只读状态和 SHA-256 版本。
- 宿主只使用 Node.js 标准库，没有第三方依赖；客户端只依赖模块表里的 `react`，不导入 DSH 客户端私有包。
- 布局全部继承主题变量，没有硬编码浅色值；窄容器重新排布，触控下放大编辑器文字。样式和图标随源码本地提供。
- 不修改 DSH 源码、核心提示词或无关插件，不主动向模型注入额外规则，只管理原有的规则文件。
- 文件候选名、`.git` 标记与链预算对齐本机 `@deepseek-ai/dsh-agent-instructions` 的默认值（`.git`、`AGENTS.md` / `CLAUDE.md`、`*.local.md`、每链 64 KiB）。若你在 DSH 里改过 `instructionFileCandidates` / `localInstructionFileCandidates` / `projectRootMarkers`，需要同步 `rules.js` 里对应的常量。

## 版本

- **1.7.0**：重做编辑器工具栏——标题（H1/H2/H3，按上方标题自动缩进两个字符）、缩进（整行、空行移光标、多行选区）、表格（对话框输入行列数）、列表（有序/`-`/`·`，多行添加）、智能退格（空行删除、行尾回撤到上一行缩进位、再跳到下一行最左）。
- **1.6.0**：清除编辑器全部快捷按钮（14 个符号键、空格、回车、章节大纲）及其逻辑/样式/文案，准备重构按钮与功能。
- **1.5.0**：项目规则新增「一键总结」，DSH 后台分析代码/文档/历史对话生成规则草稿，可取消，结果作为草稿待确认保存。
- **1.4.3**：检查更新三路回退（API→raw→CDN）、章节大纲单行滚动、版本号可见与更新状态按钮。
- **1.4.2**：修复 `fetch failed` 与 `{detail}` 占位符。
- **1.4.1**：「回撤」按钮改名为「回车」（英文 Enter），「空格」「回车」去掉加粗统一字体；修复截图生成器的样式提取。
- **1.4.0**：新增「空格」与「回撤」两个编辑快捷键；新增「检查更新」与基于 GitHub 仓库 `version.json` / `CHANGELOG.md` 的校验式自动更新（宿主新增 `update.js`，RPC `update-check` / `update-install`）。详见 [CHANGELOG.md](CHANGELOG.md)。
- **1.3.0**：编辑态新增 14 个符号快捷键（中文按钮、悬停显示符号、行首替换不叠加），阅读态按标题层级折叠并提示隐藏条目数，编辑态新增章节大纲跳行。
- **1.2.0**：左栏分组折叠、层级枝线与选中态、行内软删除；右栏编辑与阅读合并单卡，新增行号槽、当前行高亮、光标/行数/字数状态栏，`Ctrl/Cmd+E` 切换模式；创建页每个候选名附中文释义。
- **1.1.0**：双栏工作区、实时排版预览、原子保存、冲突与只读保护。

## License

MIT，见 [LICENSE](LICENSE)。