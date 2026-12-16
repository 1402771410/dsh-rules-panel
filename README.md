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

> 下面四张图由插件真实组件输出、按 DSH 真实主题变量（`--dsw-alias-*`）渲染后用无头 Chrome 截取，不是设计稿，也不是重画的示意图；测试夹具里的规则文件内容是举例。

### 1. 编辑态工作区

左栏分组 + 层级枝线 + 选中态；右栏卡头钉住文件身份、范围徽标、保存状态与「编辑 / 阅读」切换；带行号槽的编辑区，底部状态栏显示光标位置、行数、字数与保存状态。

![编辑态工作区](docs/shots/01-panel-edit.png)

### 2. 符号快捷键条

编辑器上方两行按钮，写中文名，悬停显示将要插入的真实符号。

![符号快捷键条](docs/shots/02-symbol-bar.png)

### 3. 阅读态章节折叠

按 `#`~`######` 层级分节，点箭头收起该节内容，标题右侧标注「已折叠 N 项」。

![阅读态章节折叠](docs/shots/03-read-fold.png)

### 4. 新建项目规则

只列 DSH 加载器认的标准候选名，每个候选下面一行小字说明谁读、要不要入库。

![新建项目规则](docs/shots/04-create.png)

## 兼容性

| 项 | 状态 |
| --- | --- |
| DSH `0.3.0-rc.2` | **实测通过**：宿主 RPC、客户端插件契约、`conversation.view` 槽位、`--dsw-alias-*` 主题变量、`--dsh-composer-height` 底部预留均正常 |
| DSH `>= 0.3.0` | 预期可用，未逐个版本回归 |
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

### 符号快捷键（编辑态，14 个）

| 按钮 | 插入 | 作用位置 |
| --- | --- | --- |
| 一级标题 | `# 标题` | 当前行行首 |
| 二级标题 | `## 标题` | 当前行行首 |
| 三级标题 | `### 标题` | 当前行行首 |
| 无序列表 | `- 条目` | 当前行行首 |
| 有序列表 | `1. 条目` | 当前行行首 |
| 待办清单 | `- [ ] 待办` | 当前行行首 |
| 引用 | `> 引用` | 当前行行首 |
| 加粗 | `**加粗**` | 光标处，停在两个 `**` 中间 |
| 斜体 | `*斜体*` | 光标处，停在两个 `*` 中间 |
| 行内代码 | `` `代码` `` | 光标处，停在两个反引号中间 |
| 链接 | `[文字](链接)` | 光标落在中括号里 |
| 代码块 | 三反引号围栏 | 插入上下围栏，光标停在块内空行 |
| 表格 | `| 表头 | 表头 |` + 分隔行 | 三行骨架，块级独占一行 |
| 分隔线 | `---` | 块级独占一行 |

标题、列表、引用属于**行首字符**：作用在光标所在行的行首，已有的 `#`、`-`、`1.`、`>`、`- [ ]` 会被**替换**而不是叠加。所以在二级标题上点「一级标题」就是降级成一级，不用先删井号。强调类、链接、代码块、表格、分隔线插在光标位置（没有选区时在文末）。所有操作只改草稿，仍要点「保存修改」；只读态与阅读态不显示这条工具条，保存/刷新进行中按钮禁用。

### 阅读态

安全的本地排版预览，不是写入副本、也不向模型注入任何内容：支持标题、段落、粗体/斜体/删除线、行内与围栏代码、引用、有序/无序与任务列表、分隔线、表格，以及 `http(s)` / `mailto` 链接。原始 HTML 只当文本显示，不解析执行；图片不自动加载，只保留 Markdown 源文本，所以打开别人的规则文件不会被其中的链接或图片带走请求。

### 章节折叠与大纲

阅读态每个标题前多一个折叠箭头，点击收起该节下全部内容（含更深层小节），标题右侧显示「已折叠 N 项」；再点展开。标题节点本身（级别、文字、样式）不变。折叠状态只属于本次页签会话，切换文件仍保留，重新打开页签会重置。编辑态的「章节大纲」行按标题列出条目，点一下跳到对应行。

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
├── client.js             # 客户端页面：React 组件 + 全部样式（自包含，无构建）
├── cordis.patch.yml      # bundle patch：启动时把插件条目插进 profile
├── locale/{zh,en}.json   # 文案
├── icon.svg
├── docs/shots/           # README 用的截图（.src/ 为渲染中间产物，不入库）
├── tools/shots.mjs       # 截图生成器：用真实组件输出 + 真实主题变量渲染 HTML
└── test/                 # client.test.mjs（渲染/交互）、rules.test.mjs（宿主逻辑）
```

## 开发与测试

```bash
node test/client.test.mjs   # 9 项：页签渲染、分组折叠、符号快捷键插入语义、阅读折叠、创建四选项
node test/rules.test.mjs    # 9 项：加载链、预算、原子保存、冲突与只读保护、软删除
node --check client.js      # 语法校验
```

两个测试文件都用 `node:test` 自带的断言，但**请逐个文件直接 `node` 运行**：在 Windows 上用 `node --test test/` 走目录发现会碰到 EPERM（子进程权限），逐个文件跑没有这个问题。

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

其余页面窗口尺寸：`02-symbol-bar` 1000×200、`03-read-fold` 1200×764、`04-create` 1200×624。

## 设计与边界

- 宿主 `index.js` 注册 Connection RPC `/dsh-rules-panel`，只接受 `owner` 身份；客户端只调用 `list` / `save` / `create` / `delete`，**不发送任意目标路径**——路径每次由宿主从会话目录和规则候选名推导，保存与删除时重新核对存在性、只读状态和 SHA-256 版本。
- 宿主只使用 Node.js 标准库，没有第三方依赖；客户端只依赖模块表里的 `react`，不导入 DSH 客户端私有包。
- 布局全部继承主题变量，没有硬编码浅色值；窄容器重新排布，触控下放大编辑器文字。样式和图标随源码本地提供。
- 不修改 DSH 源码、核心提示词或无关插件，不主动向模型注入额外规则，只管理原有的规则文件。
- 文件候选名、`.git` 标记与链预算对齐本机 `@deepseek-ai/dsh-agent-instructions` 的默认值（`.git`、`AGENTS.md` / `CLAUDE.md`、`*.local.md`、每链 64 KiB）。若你在 DSH 里改过 `instructionFileCandidates` / `localInstructionFileCandidates` / `projectRootMarkers`，需要同步 `rules.js` 里对应的常量。

## 版本

- **1.3.0**：编辑态新增 14 个符号快捷键（中文按钮、悬停显示符号、行首替换不叠加），阅读态按标题层级折叠并提示隐藏条目数，编辑态新增章节大纲跳行。
- **1.2.0**：左栏分组折叠、层级枝线与选中态、行内软删除；右栏编辑与阅读合并单卡，新增行号槽、当前行高亮、光标/行数/字数状态栏，`Ctrl/Cmd+E` 切换模式；创建页每个候选名附中文释义。
- **1.1.0**：双栏工作区、实时排版预览、原子保存、冲突与只读保护。

## License

MIT，见 [LICENSE](LICENSE)。