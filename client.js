/**
 * Browser half of Rules panel. Registers a native Conversation View tab
 * beside Chat, Trajectory, and Context. Its page mounts only when selected
 * and talks only to this bundle's owner RPC channel.
 *
 * The Rules workspace owns one native view: a rule-file menu on the left,
 * with a live plain-text editor and a safe rendered reading pane on the right.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-rules-panel',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React

    const NS = 'dshRulesPanel'
    const CHANNEL = '/dsh-rules-panel'
    // Baked in at publish time by tools/publish.mjs so the badge always shows,
    // even before any RPC completes. The version RPC is only a fallback.
    const BUILTIN_VERSION = '1.8.0'

    const zh = {
      panelLabel: '规则面板',
      viewRules: '规则',
      title: '规则',
      subtitle: '集中查看、编辑与预览当前生效的规则文件',
      summaryCounts: '全局 {global} · 项目 {project}',
      refresh: '刷新',
      loadingShort: '读取中…',
      loadingFull: '正在读取规则文件…',
      retry: '重试',
      dismiss: '关闭提示',
      menuTitle: '规则菜单',
      workspaceLabel: '当前工作区',
      scopeCount: '{count}',
      atProjectRoot: '项目根目录',
      globalTitle: '全局规则',
      projectTitle: '项目规则',
      globalDesc: '对所有项目生效',
      projectDesc: '仅对当前项目生效',
      tagGlobal: '全局',
      tagProject: '项目',
      newGlobal: '新建全局规则',
      newProject: '新建项目规则',
      groupEmptyGlobal: '尚无全局规则文件',
      groupEmptyProject: '尚无项目规则文件',
      noMoreCandidates: '当前范围可用的标准规则文件均已存在。',
      budgetWarning: '合计 {size}，超过 {budget} 预算；DSH 可能省略或截断超出部分。',
      emptyGlobalTitle: '尚未设置全局规则',
      emptyGlobalBody: '新建一个全局规则文件，开始编写适用于所有项目的规则。',
      emptyProjectTitle: '本项目还没有规则文件',
      emptyProjectBody: '新建一个项目规则文件，把仅对本项目生效的要求写进去。',
      paneEditor: '编辑',
      panePreview: '阅读',
      livePreview: '实时预览',
      textStats: '{chars} 字符 · {lines} 行',
      editorAria: '编辑规则文件 {path}',
      previewAria: '阅读预览：{path}',
      previewContentAria: '规则阅读预览',
      editorPlaceholder: '在这里编写规则…',
      previewEmptyTitle: '暂无可预览内容',
      previewEmptyBody: '在编辑区输入内容，这份规则会在这里实时排版显示。',
      readOnlyTitle: '此文件为只读',
      readOnlySymlink: '它是符号链接，请到原位置修改；这里仅保留阅读预览。',
      readOnlyTooLarge: '文件超过加载器 1 MiB 的单文件上限，DSH 不会将它加入规则。',
      readOnlyUtf8: '文件不是有效的 UTF-8 文本，无法在这里编辑。',
      statusDirty: '未保存',
      statusReadOnly: '只读',
      statusClean: '已同步到磁盘',
      unsavedCount: '{count} 项未保存',
      save: '保存修改',
      saving: '保存中…',
      discard: '放弃修改',
      savedToast: '已保存到磁盘 · {path}',
      createdToast: '已创建 · {path}',
      createGlobalTitle: '新建全局规则文件',
      createProjectTitle: '新建项目规则文件',
      createGlobalHint: '在用户级规则目录创建一个标准空文件，对所有项目生效。',
      createProjectHint: '在项目根目录创建一个标准空文件，仅对当前项目生效。',
      chooseName: '选择要创建的文件名',
      createConfirm: '创建文件',
      creating: '创建中…',
      cancel: '取消',
      confirmDiscard: '有未保存的更改，刷新会丢弃这些草稿。是否继续？',
      loadFailedTitle: '读取规则失败',
      errForbidden: '规则读写仅限本机所有者。',
      errSession: '找不到当前会话的工作目录，请重新打开该会话。',
      errReadOnly: '该文件是只读的，请在原位置编辑。',
      errConflict: '规则文件已被其他位置修改。请先复制需要的草稿，再点击刷新载入磁盘版本。',
      errTooLarge: '规则内容超过 1 MiB 的单文件上限，保存后会被加载器忽略，因此未保存。',
      errNotFound: '规则文件已不存在或不在当前加载链中，请刷新后重试。',
      errAlreadyExists: '该规则文件已存在，请刷新后直接编辑。',
      errInvalidTarget: '只能新增当前规则链支持的标准文件名。',
      errUnsupported: '不支持的操作。',
      errBadRequest: '请求内容无效，请刷新后重试。',
      errTransport: '与 DSH 的连接失败：{detail}',
      errIo: '文件操作失败（可能被其他程序占用），请重试。',
      groupToggle: '折叠或展开「{title}」',
      collapseHint: '折叠分组',
      expandHint: '展开分组',
      deleteFile: '删除 {name}',
      deleteTitle: '删除规则文件',
      deleteBody: '这会把这个文件从磁盘移走，并从待加载的规则链中移除；面板会在同目录留下一个 .bak 备份，可手动恢复。',
      deleteConfirm: '删除文件',
      deleting: '删除中…',
      deletedToast: '已删除 {path} · 备份 {backup}',
      modeEdit: '编辑',
      modeRead: '阅读',
      modeSwitchLabel: '编辑与阅读切换',
      modeEditHint: '编辑模式（Ctrl/Cmd+E 切换）',
      modeReadHint: '阅读模式（Ctrl/Cmd+E 切换）',
      statsCaret: '第 {line} 行，第 {column} 列',
      statsLines: '共 {lines} 行',
      statsChars: '{chars} 字符',
      stateSaved: '已保存',
      stateUnsaved: '未保存',
      stateReadOnly: '只读',
      wrapNote: '自动换行',
      tabHint: 'Tab 插入两个空格；Ctrl/Cmd+S 保存；Ctrl/Cmd+E 切换编辑与阅读',
      multiLineNote: '长行自动换行后行号仍按 1 行计',
      createHint: '读取顺序：全局 {dsh}/AGENTS.md → {agents}/AGENTS.md，然后从项目根目录逐层到当前工作目录；同一目录内先读基础文件、再读 .local 覆盖层。两条链各自有 64 KiB 预算，越靠近当前目录越具体。',
      noteAgents: '通用标准入口：团队共享的构建、测试、代码风格约定放这里，提交到仓库。',
      noteClaude: 'Claude Code 兼容别名：DSH 同样读取；若与同目录 AGENTS.md 内容一致（忽略首尾空白）只渲染一次，通常用软链或同步副本。',
      noteAgentsLocal: '本机个人覆盖层：在每个目录的基础文件之后追加读取，适合只对自己生效、不提交的临时约定（建议写进 .gitignore）。',
      noteClaudeLocal: 'Claude Code 兼容的本机覆盖层：地位等同 AGENTS.local.md，同目录排在它之后，同样不建议提交。',
      errGeneric: '操作失败，请重试。',
      errUpdateInvalid: '远端版本信息无效，请稍后再试。',
      errUpdateNetwork: '无法获取更新：{detail}',
      errUpdateChecksum: '下载内容校验失败，更新已取消，本机文件未改动。',
      errUpdateVersionChanged: '远端版本刚刚变化，请重新检查更新。',
      errUpdateUpToDate: '当前已是最新版本。',
      errUpdateIo: '写入更新失败：{detail}',
      updateCheck: '检查更新',
      updateChecking: '检查中…',
      updateTitle: '版本更新',
      updateCurrent: '当前 v{version}',
      updateLatest: '最新 v{version}',
      updateAvailable: '发现新版本 v{version}',
      updateAvailableShort: '有新版本 · 更新',
      updateNone: '已是最新版本',
      updateNotes: '更新说明',
      updateInstall: '立即更新到 v{version}',
      updateInstalling: '下载并校验中…',
      updateRestart: '更新已写入，请完全退出并重新打开 DSH 使新版本生效。',
      updateRelease: '在 GitHub 查看发布页',
      updateClose: '关闭',
      updateDesktopNote: '版本号与更新清单存放在 GitHub 仓库的 version.json 与 CHANGELOG.md。',
      updateErrorDetail: '详情：{detail}',
      versionHint: '当前已安装版本 v{version}',
      summarizeBtn: '一键总结',
      summarizeTitle: '根据项目代码、文档与历史对话，让 DSH 自动生成这份项目规则（后台运行，关闭窗口也会继续）',
      summarizeStarting: '正在启动总结…',
      summarizeHint: '正在总结项目规则：{phase}',
      summarizeCancel: '取消总结',
      summarizeDone: '已生成规则草稿，请检查后保存',
      summarizeCancelled: '已取消总结',
      summarizeFailed: '总结失败，请重试或更换模型',
      toolbarAria: '编辑工具栏',
      toolGroupHeading: '标题',
      toolGroupBlock: '块',
      toolGroupList: '列表',
      toolH1: '一级标题',
      toolH2: '二级标题',
      toolH3: '三级标题',
      toolH1Hint: '把当前行设为一级标题（不缩进）',
      toolH2Hint: '在当前行插入二级标题，缩进到上方一级标题下（比它缩进两个字符）',
      toolH3Hint: '在当前行插入三级标题，缩进到上方标题下（比它缩进两个字符）',
      toolIndent: '缩进',
      toolIndentHint: '把选中行（或光标所在行）行首缩进两个字符',
      toolTable: '表格',
      toolTableHint: '插入 Markdown 表格，可输入行数与列数',
      toolListOrdered: '有序列表',
      toolListOrderedHint: '给选中行加上 1. 2. 3. 列表标记',
      toolListDash: '无序列表',
      toolListDashHint: '给选中行加上 - 列表标记',
      toolListDot: '点列表',
      toolListDotHint: '给选中行加上 · 列表标记',
      tableDialogTitle: '插入表格',
      tableDialogHint: '输入表格的行数与列数（行数包含表头行）。',
      tableRowsLabel: '行数',
      tableColsLabel: '列数',
      tableConfirm: '插入表格',
      quickJumpHint: '跳到第 {line} 行',
      foldHint: '折叠本章节',
      unfoldHint: '展开本章节',
      foldedNote: '已折叠 {count} 项',
    }

    const en = {
      panelLabel: 'Rules panel',
      viewRules: 'Rules',
      title: 'Rules',
      subtitle: 'Read, edit, and preview the rule files in effect',
      summaryCounts: 'Global {global} · Project {project}',
      refresh: 'Refresh',
      loadingShort: 'Loading…',
      loadingFull: 'Reading rule files…',
      retry: 'Retry',
      dismiss: 'Dismiss message',
      menuTitle: 'Rule menu',
      workspaceLabel: 'Workspace',
      scopeCount: '{count}',
      atProjectRoot: 'Project root',
      globalTitle: 'Global rules',
      projectTitle: 'Project rules',
      globalDesc: 'Applies to every project',
      projectDesc: 'Applies only to this project',
      tagGlobal: 'Global',
      tagProject: 'Project',
      newGlobal: 'New global rule',
      newProject: 'New project rule',
      groupEmptyGlobal: 'No global rule files yet',
      groupEmptyProject: 'No project rule files yet',
      noMoreCandidates: 'Every supported standard rule filename already exists for this scope.',
      budgetWarning: 'Total {size} exceeds the {budget} budget; DSH may omit or truncate content.',
      emptyGlobalTitle: 'No global rules yet',
      emptyGlobalBody: 'Create a global rule file for guidance that should apply to every project.',
      emptyProjectTitle: 'No rules for this project yet',
      emptyProjectBody: 'Create a project rule file for guidance that applies only to this project.',
      paneEditor: 'Editor',
      panePreview: 'Reading',
      livePreview: 'Live preview',
      textStats: '{chars} chars · {lines} lines',
      editorAria: 'Edit rule file {path}',
      previewAria: 'Reading preview: {path}',
      previewContentAria: 'Rule reading preview',
      editorPlaceholder: 'Write your rules here…',
      previewEmptyTitle: 'Nothing to read yet',
      previewEmptyBody: 'Type in the editor and this rule will be typeset here as you write.',
      readOnlyTitle: 'This file is read-only',
      readOnlySymlink: 'This is a symbolic link. Edit it in place; only the reading preview is available here.',
      readOnlyTooLarge: 'The file exceeds the loader limit of 1 MiB per source file, so DSH does not include it.',
      readOnlyUtf8: 'This is not valid UTF-8 text and cannot be edited here.',
      statusDirty: 'Unsaved',
      statusReadOnly: 'Read-only',
      statusClean: 'Synced to disk',
      unsavedCount: '{count} unsaved',
      save: 'Save changes',
      saving: 'Saving…',
      discard: 'Discard changes',
      savedToast: 'Saved to disk · {path}',
      createdToast: 'Created · {path}',
      createGlobalTitle: 'New global rule file',
      createProjectTitle: 'New project rule file',
      createGlobalHint: 'Creates an empty standard file in the user-level rules directory for every project.',
      createProjectHint: 'Creates an empty standard file at the project root for this project only.',
      chooseName: 'Choose the file to create',
      createConfirm: 'Create file',
      creating: 'Creating…',
      cancel: 'Cancel',
      confirmDiscard: 'There are unsaved changes. Refreshing discards these drafts. Continue?',
      loadFailedTitle: 'Could not read rules',
      errForbidden: 'Rule access is limited to the local owner.',
      errSession: 'The working directory for this session is unavailable. Reopen the session.',
      errReadOnly: 'This file is read-only here. Edit it in place.',
      errConflict: 'The rule file changed outside this draft. Copy any text you need, then choose Refresh to load the disk version.',
      errTooLarge: 'The rule exceeds the 1 MiB source limit and the loader would ignore it, so it was not saved.',
      errNotFound: 'The rule file no longer exists or is not in the current chain. Refresh and try again.',
      errAlreadyExists: 'That rule file already exists. Refresh and edit it directly.',
      errInvalidTarget: 'Only standard filenames supported by the current rule chain can be added.',
      errUnsupported: 'This operation is not supported.',
      errBadRequest: 'The request was invalid. Refresh and try again.',
      errTransport: 'Could not reach DSH: {detail}',
      errIo: 'The file operation failed (it may be locked by another program). Try again.',
      groupToggle: 'Collapse or expand {title}',
      collapseHint: 'Collapse group',
      expandHint: 'Expand group',
      deleteFile: 'Delete {name}',
      deleteTitle: 'Delete rule file',
      deleteBody: 'This moves the file off disk and removes it from the pending rule chain. The panel leaves a .bak backup next to it so you can restore it by hand.',
      deleteConfirm: 'Delete file',
      deleting: 'Deleting…',
      deletedToast: 'Deleted {path} · backup {backup}',
      modeEdit: 'Edit',
      modeRead: 'Read',
      modeSwitchLabel: 'Switch between editing and reading',
      modeEditHint: 'Edit mode (Ctrl/Cmd+E to switch)',
      modeReadHint: 'Read mode (Ctrl/Cmd+E to switch)',
      statsCaret: 'Ln {line}, Col {column}',
      statsLines: '{lines} lines',
      statsChars: '{chars} chars',
      stateSaved: 'Saved',
      stateUnsaved: 'Unsaved',
      stateReadOnly: 'Read-only',
      wrapNote: 'soft wrap',
      tabHint: 'Tab inserts two spaces; Ctrl/Cmd+S saves; Ctrl/Cmd+E switches edit and read',
      multiLineNote: 'Wrapped long lines still count as one line number',
      createHint: 'Load order: global {dsh}/AGENTS.md then {agents}/AGENTS.md, then from the project root down to the current working directory; inside a directory base files load before their .local overlay. Each chain has a 64 KiB budget, and files closer to the working directory are more specific.',
      noteAgents: 'The standard entry point: shared build, test and style conventions for the team live here and are committed.',
      noteClaude: 'A Claude Code compatible alias. DSH reads it too; when it matches AGENTS.md in the same directory (ignoring outer whitespace) it renders once, so it is usually a symlink or synced copy.',
      noteAgentsLocal: 'A machine-local overlay: read after the base files in each directory, for temporary conventions that only apply to you and should not be committed (add it to .gitignore).',
      noteClaudeLocal: 'The Claude Code compatible local overlay: same standing as AGENTS.local.md, ordered after it in the same directory, and equally not meant to be committed.',
      errGeneric: 'The operation failed. Try again.',
      errUpdateInvalid: 'The published version metadata is invalid. Try again later.',
      errUpdateNetwork: 'Could not reach the update source: {detail}',
      errUpdateChecksum: 'The downloaded files failed verification. The update was cancelled and local files are untouched.',
      errUpdateVersionChanged: 'The published version changed. Check for updates again.',
      errUpdateUpToDate: 'Already running the latest version.',
      errUpdateIo: 'Could not write the update: {detail}',
      updateCheck: 'Check for updates',
      updateChecking: 'Checking…',
      updateTitle: 'Version update',
      updateCurrent: 'Current v{version}',
      updateLatest: 'Latest v{version}',
      updateAvailable: 'New version v{version} available',
      updateAvailableShort: 'Update available',
      updateNone: 'Up to date',
      updateNotes: 'Release notes',
      updateInstall: 'Update to v{version}',
      updateInstalling: 'Downloading and verifying…',
      updateRestart: 'The update was written. Quit and reopen DSH to run the new version.',
      updateRelease: 'Open the releases page on GitHub',
      updateClose: 'Close',
      updateDesktopNote: 'The version and update manifest live in this repository: version.json and CHANGELOG.md.',
      updateErrorDetail: 'Details: {detail}',
      versionHint: 'Installed version v{version}',
      summarizeBtn: 'One-click rules',
      summarizeTitle: 'Let DSH write this project rule from the code, docs and conversation history (runs in the background, safe to close the window)',
      summarizeStarting: 'Starting summary…',
      summarizeHint: 'Summarizing project rules: {phase}',
      summarizeCancel: 'Cancel summary',
      summarizeDone: 'Rule draft generated — review and save it',
      summarizeCancelled: 'Summary cancelled',
      summarizeFailed: 'Summary failed — retry or change the model',
      toolbarAria: 'Editing toolbar',
      toolGroupHeading: 'Heading',
      toolGroupBlock: 'Block',
      toolGroupList: 'List',
      toolH1: 'H1',
      toolH2: 'H2',
      toolH3: 'H3',
      toolH1Hint: 'Make the current line a level-1 heading (no indent)',
      toolH2Hint: 'Insert a level-2 heading on this line, indented two characters under the H1 above',
      toolH3Hint: 'Insert a level-3 heading on this line, indented two characters under the heading above',
      toolIndent: 'Indent',
      toolIndentHint: 'Indent the selected line(s), or the caret line, by two characters',
      toolTable: 'Table',
      toolTableHint: 'Insert a Markdown table; choose rows and columns',
      toolListOrdered: 'Ordered list',
      toolListOrderedHint: 'Prefix selected lines with 1. 2. 3.',
      toolListDash: 'Dash list',
      toolListDashHint: 'Prefix selected lines with -',
      toolListDot: 'Dot list',
      toolListDotHint: 'Prefix selected lines with ·',
      tableDialogTitle: 'Insert table',
      tableDialogHint: 'Enter the rows and columns (rows include the header row).',
      tableRowsLabel: 'Rows',
      tableColsLabel: 'Columns',
      tableConfirm: 'Insert table',
      quickJumpHint: 'Jump to line {line}',
      foldHint: 'Collapse this section',
      unfoldHint: 'Expand this section',
      foldedNote: '{count} items hidden',
    }

    const ERROR_KEYS = {
      'rules-panel/forbidden': 'errForbidden',
      'rules-panel/session-not-found': 'errSession',
      'rules-panel/read-only': 'errReadOnly',
      'rules-panel/conflict': 'errConflict',
      'rules-panel/too-large': 'errTooLarge',
      'rules-panel/not-found': 'errNotFound',
      'rules-panel/io': 'errIo',
      'rules-panel/already-exists': 'errAlreadyExists',
      'rules-panel/invalid-target': 'errInvalidTarget',
      'rules-panel/unsupported': 'errUnsupported',
      'rules-panel/bad-request': 'errBadRequest',
      'rules-panel/update-invalid': 'errUpdateInvalid',
      'rules-panel/update-network': 'errUpdateNetwork',
      'rules-panel/update-checksum': 'errUpdateChecksum',
      'rules-panel/update-version-changed': 'errUpdateVersionChanged',
      'rules-panel/update-up-to-date': 'errUpdateUpToDate',
      'rules-panel/update-io': 'errUpdateIo',
      'rules-panel/summarize-failed': 'summarizeFailed',
      'rules-panel/summarize-no-model': 'summarizeFailed',
    }

    function fmt(template, values) {
      return String(template).replace(/\{(\w+)\}/g, (match, key) => {
        const value = values[key]
        return value === undefined ? match : String(value)
      })
    }

    function prettyError(t, error) {
      const code = error && typeof error === 'object' ? error.code : undefined
      const detail = error instanceof Error ? error.message : String(error ?? '')
      if (code === 'rules-panel/transport') return fmt(t('errTransport'), { detail })
      const key = ERROR_KEYS[code]
      if (key !== undefined) return fmt(t(key), { detail })
      return detail || t('errGeneric')
    }

    function formatBytes(bytes) {
      if (bytes < 1024) return bytes + ' B'
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(bytes < 10240 ? 1 : 0) + ' KiB'
      return (bytes / (1024 * 1024)).toFixed(1) + ' MiB'
    }

    function draftKey(scope, path) {
      return scope + '\u0000' + path
    }

    function locationLabel(file, scope, t) {
      if (file.label !== file.name) {
        const directory = file.label.split('/').slice(0, -1).join('/')
        if (directory) return directory
      }
      return scope === 'global' ? file.label : t('atProjectRoot')
    }

    function basenameOf(path) {
      return String(path).split(/[\\/]/).filter(Boolean).pop() ?? path
    }

    /* ---------------------------------------------------------------------
     * A small, safe Markdown reader. It builds React nodes only: raw HTML is
     * shown as text, links accept http(s)/mailto only, and no interpreted
     * HTML ever reaches the page. The editable source stays plain text.
     * ------------------------------------------------------------------- */
    const PREF_KEY = 'dsh-rules-panel:ui'
    const CREATE_NOTES = {
      'AGENTS.md': 'noteAgents',
      'CLAUDE.md': 'noteClaude',
      'AGENTS.local.md': 'noteAgentsLocal',
      'CLAUDE.local.md': 'noteClaudeLocal',
    }
    function readPrefs() {
      if (typeof localStorage === 'undefined') return {}
      try {
        const raw = localStorage.getItem(PREF_KEY)
        const parsed = raw === null ? null : JSON.parse(raw)
        return parsed !== null && typeof parsed === 'object' ? parsed : {}
      } catch (error) {
        return {}
      }
    }
    function writePrefs(patch) {
      if (typeof localStorage === 'undefined') return
      try {
        localStorage.setItem(PREF_KEY, JSON.stringify({ ...readPrefs(), ...patch }))
      } catch (error) {
        // 偏好保存失败不影响面板使用
      }
    }
    function safeHref(raw) {
      if (!/^(https?:\/\/|mailto:)/i.test(raw)) return undefined
      try {
        return new URL(raw).href
      } catch {
        return undefined
      }
    }

    function inlineTokens(text, prefix) {
      const out = []
      let buffer = ''
      let key = 0
      let index = 0
      const flush = () => {
        if (buffer !== '') {
          out.push(buffer)
          buffer = ''
        }
      }
      while (index < text.length) {
        const char = text[index]
        if (char === '\\' && index + 1 < text.length && /[\\`*{}_\[\]()#+\-.!>~]/.test(text[index + 1])) {
          buffer += text[index + 1]
          index += 2
          continue
        }
        if (char === '`') {
          let count = 1
          while (text[index + count] === '`') count += 1
          const fence = '`'.repeat(count)
          const end = text.indexOf(fence, index + count)
          if (end > index + count) {
            flush()
            out.push(h('code', { key: prefix + '-code-' + key++, className: 'dsh-rules-inline-code' }, text.slice(index + count, end)))
            index = end + count
            continue
          }
          buffer += fence
          index += count
          continue
        }
        if (text.startsWith('***', index) || text.startsWith('___', index)) {
          const delimiter = text.slice(index, index + 3)
          const end = text.indexOf(delimiter, index + 3)
          if (end > index + 3) {
            flush()
            const id = key++
            out.push(h('strong', { key: prefix + '-strong-em-' + id }, h('em', null, inlineTokens(text.slice(index + 3, end), prefix + '-se-' + id))))
            index = end + 3
            continue
          }
        }
        if (text.startsWith('**', index) || text.startsWith('__', index)) {
          const delimiter = text.slice(index, index + 2)
          const end = text.indexOf(delimiter, index + 2)
          if (end > index + 2) {
            flush()
            const id = key++
            out.push(h('strong', { key: prefix + '-strong-' + id }, inlineTokens(text.slice(index + 2, end), prefix + '-s-' + id)))
            index = end + 2
            continue
          }
        }
        if (char === '*' || char === '_') {
          const end = text.indexOf(char, index + 1)
          if (end > index + 1 && text[end - 1] !== ' ') {
            flush()
            const id = key++
            out.push(h('em', { key: prefix + '-em-' + id }, inlineTokens(text.slice(index + 1, end), prefix + '-e-' + id)))
            index = end + 1
            continue
          }
        }
        if (text.startsWith('~~', index)) {
          const end = text.indexOf('~~', index + 2)
          if (end > index + 2) {
            flush()
            const id = key++
            out.push(h('del', { key: prefix + '-del-' + id }, inlineTokens(text.slice(index + 2, end), prefix + '-d-' + id)))
            index = end + 2
            continue
          }
        }
        if (char === '[') {
          const match = /^\[([^\]\n]+)\]\(([^)\s]+)\)/.exec(text.slice(index))
          if (match) {
            const href = safeHref(match[2])
            if (href !== undefined) {
              flush()
              const id = key++
              out.push(h('a', { key: prefix + '-link-' + id, href, target: '_blank', rel: 'noreferrer noopener nofollow' }, inlineTokens(match[1], prefix + '-a-' + id)))
              index += match[0].length
              continue
            }
          }
        }
        buffer += char
        index += 1
      }
      flush()
      return out
    }

    function renderInline(text, prefix) {
      const lines = String(text).split('\n')
      const out = []
      lines.forEach((line, index) => {
        if (index > 0) out.push(h('br', { key: prefix + '-break-' + index }))
        out.push(...inlineTokens(line, prefix + '-line-' + index))
      })
      return out
    }

    function splitTableRow(line) {
      let value = line.trim()
      if (value.startsWith('|')) value = value.slice(1)
      if (value.endsWith('|')) value = value.slice(0, -1)
      return value.split('|').map(cell => cell.trim())
    }

    function isTableSeparator(line) {
      return /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line)
    }

    function startsBlock(line) {
      return /^\s{0,3}(#{1,6}\s|```|~~~|>|(?:[-*+]|\d+[.)])\s+)/.test(line)
        || /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)
    }

    function renderMarkdown(source, prefix = 'md') {
      const lines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n')
      const out = []
      let i = 0
      let blockKey = 0
      while (i < lines.length) {
        const line = lines[i]
        if (/^\s*$/.test(line)) {
          i += 1
          continue
        }
        const keyId = prefix + '-' + blockKey++
        const fence = /^\s{0,3}(```+|~~~+)\s*([^\s`~]*)\s*$/.exec(line)
        if (fence) {
          const marker = fence[1][0]
          const openingLength = fence[1].length
          const code = []
          i += 1
          while (i < lines.length) {
            const closing = /^\s{0,3}([`~]+)\s*$/.exec(lines[i])
            if (closing && closing[1][0] === marker && closing[1].length >= openingLength) {
              i += 1
              break
            }
            code.push(lines[i])
            i += 1
          }
          out.push(h('pre', { key: keyId, className: 'dsh-rules-codeblock' }, h('code', null, code.join('\n'))))
          continue
        }
        const heading = /^\s{0,3}(#{1,6})\s+(.*)$/.exec(line)
        if (heading) {
          out.push(h('h' + heading[1].length, { key: keyId }, renderInline(heading[2], keyId)))
          i += 1
          continue
        }
        if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
          out.push(h('hr', { key: keyId }))
          i += 1
          continue
        }
        if (/^\s{0,3}>/.test(line)) {
          const quoted = []
          while (i < lines.length && /^\s{0,3}>/.test(lines[i])) {
            quoted.push(lines[i].replace(/^\s{0,3}>\s?/, ''))
            i += 1
          }
          out.push(h('blockquote', { key: keyId }, renderMarkdown(quoted.join('\n'), keyId + '-q')))
          continue
        }
        if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
          const headers = splitTableRow(line)
          const rows = []
          i += 2
          while (i < lines.length && lines[i].includes('|') && !/^\s*$/.test(lines[i])) {
            rows.push(splitTableRow(lines[i]))
            i += 1
          }
          const head = h('thead', null, h('tr', null, headers.map((cell, ci) => h('th', { key: keyId + '-h-' + ci }, renderInline(cell, keyId + '-h-' + ci)))))
          const body = rows.length === 0 ? null : h('tbody', null, rows.map((row, ri) => h('tr', { key: keyId + '-r-' + ri }, headers.map((_, ci) => h('td', { key: keyId + '-c-' + ri + '-' + ci }, renderInline(row[ci] ?? '', keyId + '-c-' + ri + '-' + ci))))))
          out.push(h('div', { key: keyId, className: 'dsh-rules-table-wrap' }, h('table', { className: 'dsh-rules-table' }, head, body)))
          continue
        }
        const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line)
        if (item) {
          const ordered = /^\d/.test(item[2])
          const items = []
          while (i < lines.length) {
            const next = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i])
            if (!next || /^\d/.test(next[2]) !== ordered) break
            const depth = Math.min(4, Math.floor(next[1].replace(/\t/g, '  ').length / 2))
            const itemKey = keyId + '-item-' + items.length
            const task = /^\[([ xX])\]\s+(.*)$/.exec(next[3])
            const body = task ? task[2] : next[3]
            const children = []
            if (task) {
              children.push(h('input', {
                key: itemKey + '-box',
                type: 'checkbox',
                className: 'dsh-rules-task-box',
                checked: task[1].toLowerCase() === 'x',
                disabled: true,
                readOnly: true,
                'aria-label': body,
              }))
              children.push(h('span', { key: itemKey + '-text' }, renderInline(body, itemKey)))
            } else {
              children.push(...renderInline(body, itemKey))
            }
            items.push(h('li', { key: itemKey, 'data-depth': depth }, children))
            i += 1
          }
          out.push(h(ordered ? 'ol' : 'ul', { key: keyId, className: 'dsh-rules-markdown-list' }, items))
          continue
        }
        const paragraph = [line]
        i += 1
        while (i < lines.length && !/^\s*$/.test(lines[i]) && !startsBlock(lines[i])) {
          if (lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) break
          paragraph.push(lines[i])
          i += 1
        }
        out.push(h('p', { key: keyId }, renderInline(paragraph.join('\n'), keyId)))
      }
      return out
    }

    function Icon({ name, size = 14 }) {
      const common = {
        viewBox: '0 0 16 16',
        width: size,
        height: size,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        focusable: false,
      }
      let shapes
      if (name === 'rules') shapes = [
        h('path', { key: 'p', d: 'M3 2.5h6.2L12.5 6v7.5H3z' }),
        h('path', { key: 'f', d: 'M9 2.5V6h3.5' }),
        h('path', { key: 'l1', d: 'M5.2 8.4h4.6' }),
        h('path', { key: 'l2', d: 'M5.2 10.9h3.5' }),
      ]
      else if (name === 'globe') shapes = [
        h('circle', { key: 'c', cx: 8, cy: 8, r: 5.5 }),
        h('path', { key: 'p', d: 'M2.5 8h11M8 2.5c3.3 3.1 3.3 7.9 0 11M8 2.5c-3.3 3.1-3.3 7.9 0 11' }),
      ]
      else if (name === 'folder') shapes = [h('path', { key: 'p', d: 'M2 4.5h4l1.3 1.5H14v6.5H2z' })]
      else if (name === 'plus') shapes = [h('path', { key: 'p', d: 'M8 3.5v9M3.5 8h9' })]
      else if (name === 'alert') shapes = [
        h('path', { key: 'p', d: 'M8 2.5L14 13H2z' }),
        h('path', { key: 'l', d: 'M8 6.5v3.2M8 11.4v.1' }),
      ]
      else if (name === 'check') shapes = [h('path', { key: 'p', d: 'M3 8.5l3.2 3L13 5' })]
      else if (name === 'lock') shapes = [
        h('path', { key: 'p', d: 'M4.5 7V5.3a3.5 3.5 0 017 0V7' }),
        h('rect', { key: 'r', x: 3.5, y: 7, width: 9, height: 6, rx: 1 }),
        h('path', { key: 'k', d: 'M8 9.5v1.5' }),
      ]
      else if (name === 'edit') shapes = [
        h('path', { key: 'p', d: 'M10.2 2.6l3.2 3.2-7.8 7.8-3.7.5.5-3.7z' }),
        h('path', { key: 'l', d: 'M9 3.8l3.2 3.2' }),
      ]
      else if (name === 'book') shapes = [
        h('path', { key: 'p', d: 'M2 4.2c2.2-.7 4.2-.2 6 1.3 1.8-1.5 3.8-2 6-1.3v7.3c-2.2-.6-4.2 0-6 1.3-1.8-1.3-3.8-1.9-6-1.3z' }),
        h('path', { key: 'l', d: 'M8 5.5v7.3' }),
      ]
      else if (name === 'refresh') shapes = [
        h('path', { key: 'a', d: 'M13 3.2v3.3H9.7' }),
        h('path', { key: 'b', d: 'M13 6.4A5.5 5.5 0 1 0 13.2 10' }),
      ]
      else if (name === 'chevron') shapes = [h('path', { key: 'p', d: 'M3.6 6.2L8 10.6l4.4-4.4' })]
      else if (name === 'trash') shapes = [
        h('path', { key: 'lid', d: 'M2.8 4.4h10.4' }),
        h('path', { key: 'top', d: 'M5.9 4.4V2.9h4.2v1.5' }),
        h('path', { key: 'body', d: 'M4.3 4.4l.6 8.7h6.2l.6-8.7' }),
        h('path', { key: 'line', d: 'M6.7 6.9v3.9M9.3 6.9v3.9' }),
      ]
      else shapes = []
      return h('svg', common, shapes)
    }

    const CSS = `
.dsh-rules-root { --dsh-rules-mono: ui-monospace, "Cascadia Mono", "SFMono-Regular", Consolas, monospace; display: flex; flex-direction: column; box-sizing: border-box; height: 100%; min-height: 0; padding-bottom: calc(var(--dsh-composer-height, 164px) + 8px); overflow: hidden; isolation: isolate; color: var(--dsw-alias-label-primary); font-family: inherit; font-size: 13px; line-height: 1.5; text-align: left; }
.dsh-rules-root *, .dsh-rules-root *::before, .dsh-rules-root *::after { box-sizing: border-box; }
.dsh-rules-frame { --dsh-rules-line: var(--dsw-alias-border-l1); display: flex; flex-direction: column; gap: 12px; box-sizing: border-box; width: 100%; max-width: 1480px; height: 100%; min-height: 0; margin: 0 auto; padding: 16px 22px 6px; container-type: inline-size; container-name: rules-frame; }
.dsh-rules-topbar { display: flex; align-items: center; justify-content: space-between; flex: none; flex-wrap: wrap; gap: 8px 14px; min-width: 0; }
.dsh-rules-brand { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1 1 240px; }
.dsh-rules-brand-icon { display: grid; place-items: center; flex: none; width: 34px; height: 34px; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-1)); border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 20%, var(--dsw-alias-border-l1)); border-radius: 10px; }
.dsh-rules-heading-group { min-width: 0; }
.dsh-rules-title { margin: 0; color: var(--dsw-alias-label-primary); font-size: 18px; font-weight: 650; line-height: 1.4; letter-spacing: .015em; }
.dsh-rules-version { display: inline-block; margin-left: 9px; padding: 2px 9px; border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, var(--dsh-rules-line)); border-radius: 7px; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-base)); font-family: var(--dsh-rules-mono); font-size: 11.5px; font-weight: 600; line-height: 1.5; vertical-align: 2px; letter-spacing: .01em; }
.dsh-rules-subtitle { margin: 2px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.5; }
.dsh-rules-topactions { display: flex; flex: none; align-items: center; flex-wrap: wrap; gap: 8px; }
.dsh-rules-unsaved-badge { display: inline-flex; align-items: center; flex: none; padding: 4px 9px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 28%, transparent); border-radius: 999px; color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent); font-size: 11px; font-weight: 600; line-height: 1.4; white-space: nowrap; }
.dsh-rules-btn { appearance: none; -webkit-appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 32px; padding: 6px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; font-weight: 550; line-height: 1.4; white-space: nowrap; cursor: pointer; transition: background 120ms ease, border-color 120ms ease, color 120ms ease, opacity 120ms ease; }
.dsh-rules-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l2); }
.dsh-rules-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-rules-btn:disabled { opacity: .42; cursor: default; }
.dsh-rules-btn--ghost { border-color: transparent; background: transparent; color: var(--dsw-alias-label-secondary); font-weight: 500; }
.dsh-rules-btn--ghost:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); border-color: transparent; }
.dsh-rules-btn--primary { color: var(--dsw-alias-bg-base); background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); font-weight: 600; }
.dsh-rules-btn--primary:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 88%, var(--dsw-alias-label-primary)); border-color: var(--dsw-alias-brand-primary); }
.dsh-rules-btn--quiet { border-color: var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-secondary); font-weight: 500; }
.dsh-rules-btn--quiet:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.dsh-rules-btn--update { color: var(--dsw-alias-brand-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, var(--dsh-rules-line)); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, var(--dsw-alias-bg-base)); font-weight: 600; }
.dsh-rules-summarize-btn { color: var(--dsw-alias-brand-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 38%, var(--dsh-rules-line)); }
.dsh-rules-summarize-bar { display: flex; flex: none; align-items: center; gap: 9px; flex-wrap: wrap; margin: 0 14px 10px; padding: 8px 11px; border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, var(--dsh-rules-line)); border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, var(--dsw-alias-bg-base)); color: var(--dsw-alias-label-primary); font-size: 11.5px; line-height: 1.55; }
.dsh-rules-summarize-spin { flex: none; width: 14px; height: 14px; border: 2px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, transparent); border-top-color: var(--dsw-alias-brand-primary); border-radius: 50%; animation: dsh-rules-spin 800ms linear infinite; }
@keyframes dsh-rules-spin { to { transform: rotate(360deg); } }
.dsh-rules-summarize-cancel { margin-left: auto; min-height: 24px; padding: 2px 9px; font-size: 11px; }
@media (prefers-reduced-motion: reduce) { .dsh-rules-summarize-spin { animation: none; } }
.dsh-rules-banner { display: flex; flex: none; align-items: flex-start; gap: 8px; padding: 8px 11px; margin: 0; border: 1px solid; border-radius: 10px; font-size: 12px; line-height: 1.55; overflow-wrap: anywhere; }
.dsh-rules-banner > span { flex: 1; min-width: 0; }
.dsh-rules-banner--ok { color: var(--dsw-alias-label-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 32%, var(--dsw-alias-border-l1)); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 8%, var(--dsw-alias-bg-layer-1)); }
.dsh-rules-banner--ok .dsh-rules-banner-icon { color: var(--dsw-alias-state-success-primary); }
.dsh-rules-banner--error { color: var(--dsw-alias-label-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 38%, var(--dsw-alias-border-l1)); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-layer-1)); }
.dsh-rules-banner--error .dsh-rules-banner-icon { color: var(--dsw-alias-state-error-primary); }
.dsh-rules-banner-icon { flex: none; display: inline-flex; margin-top: 2px; }
.dsh-rules-banner-close { appearance: none; -webkit-appearance: none; flex: none; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; margin: -2px -4px -2px 0; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 17px; line-height: 1; cursor: pointer; }
.dsh-rules-banner-close:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dsh-rules-banner-close:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dsh-rules-main { display: grid; grid-template-columns: clamp(204px, 24%, 242px) minmax(0, 1fr); flex: 1 1 0; align-items: stretch; gap: 14px; min-width: 0; min-height: 0; }
.dsh-rules-sidebar { display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; border: 1px solid var(--dsh-rules-line); border-radius: 16px; background: var(--dsw-alias-bg-layer-1); box-shadow: 0 1px 2px color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent); }
.dsh-rules-side-head { display: flex; align-items: center; justify-content: space-between; flex: none; gap: 8px; padding: 15px 15px 9px; }
.dsh-rules-side-title { margin: 0; color: var(--dsw-alias-label-primary); font-size: 12.5px; font-weight: 650; line-height: 1.5; letter-spacing: .02em; }
.dsh-rules-side-count { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.5; font-variant-numeric: tabular-nums; }
.dsh-rules-side-scroll { display: flex; flex: 1 1 0; flex-direction: column; gap: 12px; min-height: 0; overflow-y: auto; scrollbar-gutter: stable; padding: 2px 9px 10px; }
.dsh-rules-group { min-width: 0; }
.dsh-rules-group-head { display: flex; align-items: center; gap: 7px; min-width: 0; padding: 5px 6px 3px; }
.dsh-rules-group-icon { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 7px; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 11%, transparent); }
.dsh-rules-group[data-scope="project"] .dsh-rules-group-icon { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 11%, transparent); }
.dsh-rules-group-name { flex: 1 1 auto; min-width: 0; margin: 0; color: var(--dsw-alias-label-primary); font-size: 12.5px; font-weight: 650; line-height: 1.45; }
.dsh-rules-group-count { display: inline-grid; place-items: center; flex: none; min-width: 19px; height: 18px; padding: 0 5px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; color: var(--dsw-alias-label-secondary); background: color-mix(in srgb, var(--dsw-alias-bg-base) 55%, transparent); font-size: 10.5px; font-weight: 500; line-height: 1; font-variant-numeric: tabular-nums; }
.dsh-rules-group-desc { margin: 0 6px 6px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.5; }
.dsh-rules-group-warning { display: flex; align-items: flex-start; gap: 5px; margin: 0 4px 6px; padding: 6px 7px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 30%, var(--dsw-rules-line)); border-radius: 7px; color: var(--dsw-alias-label-secondary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, transparent); font-size: 10.5px; line-height: 1.5; overflow-wrap: anywhere; }
.dsh-rules-group-warning > svg { flex: none; margin-top: 1px; color: var(--dsw-alias-state-warn-primary); }
.dsh-rules-filelist { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.dsh-rules-file { appearance: none; -webkit-appearance: none; position: relative; display: flex; align-items: flex-start; gap: 8px; width: 100%; min-height: 38px; margin: 0; padding: 7px 8px 7px 10px; border: 1px solid transparent; border-radius: 9px; color: var(--dsw-alias-label-primary); background: transparent; font: inherit; font-size: 12.5px; line-height: 1.45; text-align: left; cursor: pointer; transition: background 120ms ease, border-color 120ms ease; }
.dsh-rules-file::before { content: ""; position: absolute; top: 9px; bottom: 9px; left: 0; width: 3px; border-radius: 0 3px 3px 0; background: var(--dsw-alias-brand-primary); opacity: 0; transition: opacity 120ms ease; }
.dsh-rules-file:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-bg-base) 50%, transparent); }
.dsh-rules-file[data-active="true"] { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 25%, var(--dsh-rules-line)); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-layer-1)); }
.dsh-rules-file[data-active="true"]::before { opacity: 1; }
.dsh-rules-file:disabled { opacity: .6; cursor: default; }
.dsh-rules-file:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dsh-rules-file-icon { display: inline-flex; flex: none; margin-top: 1px; color: var(--dsw-alias-label-secondary); }
.dsh-rules-file[data-active="true"] .dsh-rules-file-icon { color: var(--dsw-alias-brand-primary); }
.dsh-rules-file-text { display: flex; flex: 1 1 auto; flex-direction: column; gap: 1px; min-width: 0; }
.dsh-rules-file-name { display: block; overflow: hidden; color: var(--dsw-alias-label-primary); font-size: 12.5px; font-weight: 500; line-height: 1.45; text-overflow: ellipsis; white-space: nowrap; }
.dsh-rules-file[data-active="true"] .dsh-rules-file-name { font-weight: 650; }
.dsh-rules-file-sub { display: block; overflow: hidden; color: var(--dsw-alias-label-secondary); font-family: var(--dsh-rules-mono); font-size: 10.5px; font-weight: 400; line-height: 1.45; text-overflow: ellipsis; white-space: nowrap; }
.dsh-rules-file-dot { flex: none; width: 6px; height: 6px; margin-top: 6px; border-radius: 50%; background: var(--dsw-alias-state-warn-primary); }
.dsh-rules-file-lock { display: inline-flex; flex: none; margin-top: 1px; color: var(--dsw-alias-label-secondary); }
.dsh-rules-group-empty { margin: 0 4px 2px; padding: 9px 9px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 9px; color: var(--dsw-alias-label-secondary); background: color-mix(in srgb, var(--dsw-alias-bg-base) 42%, transparent); font-size: 11px; line-height: 1.55; }
.dsh-rules-group-add { appearance: none; -webkit-appearance: none; display: flex; align-items: center; gap: 6px; width: calc(100% - 8px); min-height: 30px; margin: 7px 4px 0; padding: 5px 8px; border: 1px dashed color-mix(in srgb, var(--dsw-alias-border-l2) 85%, transparent); border-radius: 8px; color: var(--dsw-alias-label-secondary); background: transparent; font: inherit; font-size: 11.5px; font-weight: 500; line-height: 1.45; text-align: left; cursor: pointer; transition: color 120ms ease, background 120ms ease, border-color 120ms ease; }
.dsh-rules-group-add:hover:not(:disabled) { color: var(--dsw-alias-brand-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, var(--dsh-rules-line)); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, transparent); }
.dsh-rules-group-add[data-active="true"] { color: var(--dsw-alias-brand-primary); border-style: solid; border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 38%, var(--dsh-rules-line)); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, transparent); }
.dsh-rules-group-add:disabled { opacity: .42; cursor: default; }
.dsh-rules-group-add:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dsh-rules-side-foot { display: flex; align-items: center; flex: none; gap: 6px; min-width: 0; padding: 10px 14px; border-top: 1px solid var(--dsh-rules-line); color: var(--dsw-alias-label-secondary); font-size: 10.5px; line-height: 1.5; }
.dsh-rules-side-foot > span:first-child { flex: none; display: inline-flex; color: var(--dsw-alias-label-secondary); }
.dsh-rules-side-foot-label { flex: none; }
.dsh-rules-side-foot-name { min-width: 0; overflow: hidden; color: var(--dsw-alias-label-primary); font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.dsh-rules-workspace { display: flex; flex: 0 1 auto; flex-direction: column; gap: 11px; min-width: 0; min-height: 0; }
.dsh-rules-docbar { display: flex; align-items: center; flex: none; flex-wrap: wrap; gap: 8px 12px; min-width: 0; padding: 1px 2px 0; }
.dsh-rules-doc-identity { display: flex; align-items: center; flex: 1 1 200px; gap: 10px; min-width: 0; }
.dsh-rules-doc-icon { display: grid; place-items: center; flex: none; width: 36px; height: 36px; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-1)); border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 19%, var(--dsh-rules-line)); border-radius: 10px; }
.dsh-rules-doc-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dsh-rules-doc-line { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; min-width: 0; }
.dsh-rules-scope-badge { display: inline-flex; align-items: center; flex: none; padding: 1px 7px; border: 1px solid; border-radius: 999px; font-size: 10.5px; font-weight: 600; line-height: 1.55; white-space: nowrap; }
.dsh-rules-scope-badge[data-scope="global"] { color: var(--dsw-alias-brand-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, transparent); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent); }
.dsh-rules-scope-badge[data-scope="project"] { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 28%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 8%, transparent); }
.dsh-rules-docpath { display: block; max-width: 100%; color: var(--dsw-alias-label-secondary); font-family: var(--dsh-rules-mono); font-size: 10.5px; line-height: 1.5; overflow-wrap: anywhere; word-break: break-word; user-select: text; }
.dsh-rules-docactions { display: flex; align-items: center; flex: none; flex-wrap: wrap; gap: 6px; margin-left: auto; }
.dsh-rules-status { display: inline-flex; align-items: center; gap: 5px; flex: none; padding: 4px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; color: var(--dsw-alias-label-secondary); background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 78%, transparent); font-size: 11px; font-weight: 500; line-height: 1.35; white-space: nowrap; }
.dsh-rules-status::before { content: ""; flex: none; width: 5px; height: 5px; border-radius: 50%; background: currentColor; opacity: .85; }
.dsh-rules-status[data-tone="ok"]::before { background: var(--dsw-alias-state-success-primary); opacity: 1; }
.dsh-rules-status[data-tone="warn"] { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 30%, var(--dsh-rules-line)); color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, transparent); }
.dsh-rules-textarea { display: block; flex: 1 1 0; width: 100%; min-height: 0; margin: 0; padding: 14px 16px 18px; resize: none; border: 0; border-radius: 0; outline: none; background: transparent; color: var(--dsw-alias-label-primary); font-family: var(--dsh-rules-mono); font-size: 13px; font-weight: 400; line-height: 1.72; tab-size: 2; caret-color: var(--dsw-alias-brand-primary); scrollbar-gutter: stable; overflow: auto; transition: opacity 120ms ease; }
.dsh-rules-textarea::placeholder { color: var(--dsw-alias-label-secondary); opacity: .64; }
.dsh-rules-textarea:focus-visible { outline: none; }
.dsh-rules-textarea:read-only { opacity: .55; cursor: default; }
.dsh-rules-editor-readonly { display: flex; flex: 1 1 0; align-items: flex-start; gap: 9px; min-height: 0; padding: 18px 16px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.65; overflow-y: auto; }
.dsh-rules-editor-readonly > svg { flex: none; margin-top: 2px; }
.dsh-rules-editor-readonly strong { display: block; color: var(--dsw-alias-label-primary); font-size: 12.5px; font-weight: 600; }
.dsh-rules-editor-readonly p { margin: 3px 0 0; }
.dsh-rules-preview-scroll { flex: 1 1 0; min-height: 0; overflow-y: auto; scrollbar-gutter: stable; overscroll-behavior: contain; padding: 16px 18px 24px; }
.dsh-rules-preview { max-width: 100%; color: var(--dsw-alias-label-primary); font-family: inherit; font-size: 13.5px; font-weight: 400; line-height: 1.75; overflow-wrap: anywhere; word-break: break-word; }
.dsh-rules-preview > :first-child { margin-top: 0; }
.dsh-rules-preview > :last-child { margin-bottom: 0; }
.dsh-rules-preview p { margin: 0 0 .85em; white-space: normal; }
.dsh-rules-preview h1, .dsh-rules-preview h2, .dsh-rules-preview h3, .dsh-rules-preview h4, .dsh-rules-preview h5, .dsh-rules-preview h6 { margin: 1.2em 0 .52em; color: var(--dsw-alias-label-primary); font-weight: 650; line-height: 1.45; letter-spacing: .005em; }
.dsh-rules-preview h1 { padding-bottom: .38em; border-bottom: 1px solid var(--dsh-rules-line); font-size: 1.56em; letter-spacing: .015em; }
.dsh-rules-preview h2 { padding-bottom: .28em; border-bottom: 1px solid color-mix(in srgb, var(--dsh-rules-line) 72%, transparent); font-size: 1.31em; }
.dsh-rules-preview h3 { font-size: 1.12em; }
.dsh-rules-preview h4, .dsh-rules-preview h5, .dsh-rules-preview h6 { font-size: 1em; color: var(--dsw-alias-label-secondary); }
.dsh-rules-preview strong { font-weight: 650; }
.dsh-rules-preview em { font-style: italic; }
.dsh-rules-preview del { color: var(--dsw-alias-label-secondary); }
.dsh-rules-preview a { color: var(--dsw-alias-brand-primary); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 2px; }
.dsh-rules-preview a:hover { text-decoration-thickness: 2px; }
.dsh-rules-preview a:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; border-radius: 2px; }
.dsh-rules-preview code { font-family: var(--dsh-rules-mono); }
.dsh-rules-inline-code { padding: .12em .36em; border: 1px solid var(--dsw-rules-line); border-radius: 5px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: .88em; }
.dsh-rules-preview pre.dsh-rules-codeblock { margin: 0 0 1em; padding: 11px 12px; overflow-x: auto; border: 1px solid var(--dsw-rules-line); border-radius: 9px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: .86em; line-height: 1.65; white-space: pre; tab-size: 2; }
.dsh-rules-codeblock code { white-space: inherit; }
.dsh-rules-preview blockquote { margin: 0 0 .95em; padding: 2px 0 2px 12px; border-left: 3px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 52%, var(--dsh-rules-line)); color: var(--dsw-alias-label-secondary); }
.dsh-rules-preview blockquote > :last-child { margin-bottom: 0; }
.dsh-rules-markdown-list { margin: 0 0 .9em; padding-left: 1.45em; }
.dsh-rules-markdown-list:last-child { margin-bottom: 0; }
.dsh-rules-markdown-list li { margin: .22em 0; padding-left: .12em; }
.dsh-rules-markdown-list li[data-depth="1"] { margin-left: 1.1em; }
.dsh-rules-markdown-list li[data-depth="2"] { margin-left: 2.2em; }
.dsh-rules-markdown-list li[data-depth="3"], .dsh-rules-markdown-list li[data-depth="4"] { margin-left: 3.3em; }
.dsh-rules-task-box { margin: 0 .42em 0 -.02em; vertical-align: -.12em; accent-color: var(--dsw-alias-brand-primary); opacity: .9; }
.dsh-rules-preview hr { height: 0; margin: 1.25em 0; border: 0; border-top: 1px solid var(--dsh-rules-line); }
.dsh-rules-table-wrap { max-width: 100%; margin: 0 0 1em; overflow-x: auto; border: 1px solid var(--dsh-rules-line); border-radius: 8px; }
.dsh-rules-table { width: 100%; min-width: 280px; border-collapse: collapse; font-size: .92em; line-height: 1.55; }
.dsh-rules-table th, .dsh-rules-table td { padding: 7px 10px; border-bottom: 1px solid var(--dsh-rules-line); border-right: 1px solid var(--dsh-rules-line); text-align: left; vertical-align: top; }
.dsh-rules-table th:last-child, .dsh-rules-table td:last-child { border-right: 0; }
.dsh-rules-table tbody tr:last-child td { border-bottom: 0; }
.dsh-rules-table th { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); font-weight: 650; white-space: nowrap; }
.dsh-rules-table td { color: var(--dsw-alias-label-primary); }
.dsh-rules-preview-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0; min-height: 100%; padding: 26px 16px 38px; text-align: center; color: var(--dsw-alias-label-secondary); }
.dsh-rules-empty-art { display: grid; place-items: center; width: 46px; height: 46px; margin-bottom: 11px; border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, var(--dsh-rules-line)); border-radius: 13px; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent); }
.dsh-rules-empty-art[data-scope="project"] { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 18%, var(--dsh-rules-line)); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 8%, transparent); }
.dsh-rules-preview-empty strong, .dsh-rules-blank-title { margin: 0; color: var(--dsw-alias-label-primary); font-size: 13px; font-weight: 600; line-height: 1.55; }
.dsh-rules-preview-empty p { max-width: 250px; margin: 4px 0 0; font-size: 12px; line-height: 1.65; }
.dsh-rules-blank-wrap { display: flex; flex: 1 1 0; align-items: center; justify-content: center; min-width: 0; min-height: 0; overflow-y: auto; padding: 14px 10px 24px; }
.dsh-rules-blank { display: flex; flex-direction: column; align-items: center; max-width: 390px; padding: 6px 12px; text-align: center; color: var(--dsw-alias-label-secondary); }
.dsh-rules-blank .dsh-rules-empty-art { width: 50px; height: 50px; margin-bottom: 13px; border-radius: 14px; }
.dsh-rules-blank p { margin: 5px 0 0; font-size: 12.5px; line-height: 1.7; }
.dsh-rules-blank-actions { display: flex; justify-content: center; flex-wrap: wrap; gap: 8px; margin-top: 15px; }
.dsh-rules-create-stage { display: flex; flex: 1 1 0; flex-direction: column; min-width: 0; min-height: 0; overflow-y: auto; padding: 2px 0 20px; }
.dsh-rules-createcard { width: 100%; max-width: 620px; margin: 4px auto 0; padding: 19px 21px 17px; border: 1px solid var(--dsh-rules-line); border-radius: 16px; background: var(--dsw-alias-bg-layer-1); box-shadow: 0 1px 2px color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent); }
.dsh-rules-createhead { display: flex; align-items: flex-start; gap: 11px; min-width: 0; }
.dsh-rules-create-icon { display: grid; place-items: center; flex: none; width: 36px; height: 36px; border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 19%, var(--dsh-rules-line)); border-radius: 10px; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); }
.dsh-rules-create-text { min-width: 0; }
.dsh-rules-create-title { margin: 1px 0 0; color: var(--dsw-alias-label-primary); font-size: 15px; font-weight: 650; line-height: 1.5; }
.dsh-rules-create-desc { margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.65; }
.dsh-rules-choices { display: flex; flex-direction: column; gap: 7px; min-width: 0; margin: 16px 0 0; padding: 0; border: 0; }
.dsh-rules-choice { display: flex; align-items: flex-start; gap: 9px; min-width: 0; padding: 10px 11px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-bg-base) 44%, transparent); cursor: pointer; transition: border-color 120ms ease, background 120ms ease, box-shadow 120ms ease; }
.dsh-rules-choice:hover { border-color: var(--dsw-alias-border-l2); background: color-mix(in srgb, var(--dsw-alias-bg-base) 65%, transparent); }
.dsh-rules-choice[data-selected="true"] { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 44%, var(--dsh-rules-line)); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, var(--dsw-alias-bg-layer-1)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); }
.dsh-rules-choice input { flex: none; width: 14px; height: 14px; margin: 2px 0 0; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }
.dsh-rules-choice-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dsh-rules-choice-label { color: var(--dsw-alias-label-primary); font-size: 12.5px; font-weight: 550; line-height: 1.55; }
.dsh-rules-choice-path { display: block; color: var(--dsw-alias-label-secondary); font-family: var(--dsh-rules-mono); font-size: 10.5px; line-height: 1.55; overflow-wrap: anywhere; word-break: break-word; }
.dsh-rules-createactions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 16px; padding-top: 13px; border-top: 1px solid var(--dsh-rules-line); }
.dsh-rules-statewrap { display: flex; flex: 1 1 0; align-items: center; justify-content: center; min-height: 0; overflow-y: auto; padding: 8px 0 22px; }
.dsh-rules-statecard { display: flex; flex-direction: column; align-items: center; gap: 5px; width: min(440px, 100%); padding: 28px 24px; border: 1px solid var(--dsh-rules-line); border-radius: 16px; background: var(--dsw-alias-bg-layer-1); text-align: center; color: var(--dsw-alias-label-secondary); }
.dsh-rules-statecard strong { margin-top: 7px; color: var(--dsw-alias-label-primary); font-size: 14px; font-weight: 600; line-height: 1.55; }
.dsh-rules-statecard p { margin: 0; font-size: 12px; line-height: 1.65; overflow-wrap: anywhere; }
.dsh-rules-statecard .dsh-rules-btn { margin-top: 11px; }
.dsh-rules-statecard .dsh-rules-empty-art { margin-bottom: 3px; }
.dsh-rules-statecard[data-kind="error"] .dsh-rules-empty-art { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 24%, var(--dsh-rules-line)); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); }
.dsh-rules-spinner { width: 24px; height: 24px; border: 2px solid var(--dsw-alias-border-l2); border-top-color: var(--dsw-alias-brand-primary); border-radius: 50%; animation: dsh-rules-spin 800ms linear infinite; }
@keyframes dsh-rules-spin { to { transform: rotate(360deg); } }
.dsh-rules-sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
@container rules-frame (max-width: 900px) {
  .dsh-rules-preview-scroll { padding: 13px 16px 18px; }
  .dsh-rules-preview-empty { padding: 16px 14px 20px; }
}
@container rules-frame (max-width: 690px) {
  .dsh-rules-frame { gap: 9px; padding: 12px 12px 5px; }
  .dsh-rules-title { font-size: 16px; }
  .dsh-rules-subtitle { display: none; }
  .dsh-rules-main { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); gap: 9px; }
  .dsh-rules-sidebar { max-height: 190px; border-radius: 13px; }
  .dsh-rules-side-head { padding: 9px 12px 5px; }
  .dsh-rules-side-scroll { gap: 8px; padding: 1px 8px 7px; }
  .dsh-rules-side-foot { display: none; }
  .dsh-rules-group-desc { display: none; }
  .dsh-rules-group-add { margin-top: 4px; min-height: 28px; }
  .dsh-rules-file { min-height: 34px; padding-top: 5px; padding-bottom: 5px; }
  .dsh-rules-docactions { margin-left: 0; }
  .dsh-rules-createcard { padding: 15px 15px 14px; border-radius: 13px; }
  .dsh-rules-choices { margin-top: 12px; }
}
@media (pointer: coarse) {
  .dsh-rules-textarea { font-size: 16px; }
  .dsh-rules-file { min-height: 44px; }
  .dsh-rules-btn { min-height: 40px; }
  .dsh-rules-group-add { min-height: 40px; }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-rules-btn, .dsh-rules-file, .dsh-rules-group-add, .dsh-rules-choice { transition: none; }
  .dsh-rules-spinner { animation: none; }
}
/* ---- v1.2 侧栏层级 / 折叠 / 删除 / 单卡片行号编辑器 ---- */
.dsh-rules-root { position: relative; }
.dsh-rules-frame { position: relative; }

/* 侧栏：分组标题成为可点击整行，子项用缩进 + 竖线表达层级 */
.dsh-rules-side-scroll { gap: 6px; padding-bottom: 2px; }
.dsh-rules-group { display: flex; flex-direction: column; gap: 0; min-width: 0; padding: 0 0 2px; }
.dsh-rules-group + .dsh-rules-group { padding-top: 2px; }
.dsh-rules-group-head { display: block; margin: 0; padding: 0; }
.dsh-rules-group-toggle { appearance: none; -webkit-appearance: none; display: flex; align-items: center; gap: 6px; box-sizing: border-box; width: 100%; min-height: 28px; margin: 0; padding: 3px 7px 3px 4px; border: 1px solid transparent; border-radius: 9px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; text-align: left; cursor: pointer; transition: background 120ms ease; }
.dsh-rules-group-toggle:hover { background: color-mix(in srgb, var(--dsw-alias-bg-base) 66%, transparent); }
.dsh-rules-group-toggle:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dsh-rules-chevron { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 14px; color: var(--dsw-alias-label-secondary); transition: transform 140ms ease; }
.dsh-rules-group[data-collapsed=true] .dsh-rules-chevron { transform: rotate(-90deg); }
.dsh-rules-group-toggle .dsh-rules-group-icon { flex: none; width: 21px; height: 21px; border-radius: 7px; }
.dsh-rules-group-toggle .dsh-rules-group-name { flex: 1 1 auto; min-width: 0; margin: 0; overflow: hidden; font-size: 12.5px; font-weight: 700; letter-spacing: .01em; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.dsh-rules-group-toggle .dsh-rules-group-count { flex: none; }
.dsh-rules-group-body { display: flex; flex-direction: column; min-width: 0; padding-top: 2px; }
.dsh-rules-group-desc { margin: 0 6px 4px 27px; font-size: 10.5px; line-height: 1.5; }
.dsh-rules-group-warning { margin: 0 4px 5px 27px; }
.dsh-rules-filelist { position: relative; display: flex; flex-direction: column; gap: 1px; min-width: 0; margin: 0 0 1px 13px; padding: 1px 0 1px 10px; border-left: 1px solid var(--dsw-alias-border-l2); }
.dsh-rules-file-row { position: relative; display: flex; align-items: center; gap: 1px; min-width: 0; }
.dsh-rules-file-row::before { content: ''; position: absolute; top: 50%; left: -10px; width: 8px; height: 1px; background: var(--dsw-alias-border-l2); pointer-events: none; }
.dsh-rules-file { flex: 1 1 auto; width: auto; min-width: 0; min-height: 29px; padding: 4px 5px 4px 7px; border-radius: 8px; }
.dsh-rules-file-name { font-size: 11.5px; }
.dsh-rules-file-sub { font-size: 10px; }
.dsh-rules-file-row[data-active=true] .dsh-rules-file-name { font-weight: 650; }
.dsh-rules-file-del { appearance: none; -webkit-appearance: none; display: inline-grid; place-items: center; flex: none; box-sizing: border-box; width: 22px; height: 22px; margin-right: 2px; padding: 0; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; opacity: 0; transition: opacity 120ms ease, color 120ms ease, background 120ms ease, border-color 120ms ease; }
.dsh-rules-file-row:hover .dsh-rules-file-del,
.dsh-rules-file-row:focus-within .dsh-rules-file-del,
.dsh-rules-file-row[data-active=true] .dsh-rules-file-del { opacity: 1; }
.dsh-rules-file-del:hover:not(:disabled) { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 34%, var(--dsh-rules-line)); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); }
.dsh-rules-file-del:focus-visible { opacity: 1; outline: 2px solid var(--dsw-alias-state-error-primary); outline-offset: 1px; }
.dsh-rules-file-del:disabled { opacity: .3; cursor: default; }

/* 右区：单一文档卡片 */
.dsh-rules-doc { display: flex; flex: 1 1 0; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; border: 1px solid var(--dsh-rules-line); border-radius: 13px; background: var(--dsw-alias-bg-layer-1); }
.dsh-rules-doc:focus-within { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 38%, var(--dsh-rules-line)); }
.dsh-rules-dochead { display: flex; align-items: center; flex: none; flex-wrap: wrap; gap: 6px 12px; padding: 8px 11px; border-bottom: 1px solid var(--dsh-rules-line); background: color-mix(in srgb, var(--dsw-alias-bg-base) 40%, transparent); }
.dsh-rules-doc-id { display: flex; align-items: center; flex: 1 1 210px; gap: 9px; min-width: 0; }
.dsh-rules-doc-idicon { display: grid; place-items: center; flex: none; width: 29px; height: 29px; border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 20%, var(--dsh-rules-line)); border-radius: 9px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, transparent); color: var(--dsw-alias-brand-primary); }
.dsh-rules-doc-idtext { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.dsh-rules-doc-titlerow { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0; }
.dsh-rules-doc-title { margin: 0; color: var(--dsw-alias-label-primary); font-size: 13.5px; font-weight: 650; line-height: 1.4; }
.dsh-rules-doc-sub { display: block; max-width: 100%; overflow: hidden; color: var(--dsw-alias-label-secondary); font-family: var(--dsh-rules-mono); font-size: 10px; line-height: 1.5; text-overflow: ellipsis; white-space: nowrap; }
.dsh-rules-dochead-right { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-left: auto; }
.dsh-rules-modetabs { display: inline-flex; align-items: center; gap: 2px; padding: 2px; border: 1px solid var(--dsh-rules-line); border-radius: 9px; background: color-mix(in srgb, var(--dsw-alias-bg-base) 60%, transparent); }
.dsh-rules-modetab { appearance: none; -webkit-appearance: none; display: inline-flex; align-items: center; gap: 4px; min-height: 23px; padding: 1px 8px; border: 1px solid transparent; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; font-weight: 550; line-height: 1.4; cursor: pointer; transition: background 120ms ease, color 120ms ease; }
.dsh-rules-modetab:hover:not(:disabled):not([data-active=true]) { color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-bg-base) 85%, transparent); }
.dsh-rules-modetab[data-active=true] { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 26%, transparent); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-1)); color: var(--dsw-alias-brand-primary); }
.dsh-rules-modetab:disabled { opacity: .45; cursor: default; }
.dsh-rules-modetab:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dsh-rules-docnote { display: flex; align-items: flex-start; flex: none; gap: 6px; padding: 6px 11px; border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 26%, var(--dsh-rules-line)); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 7%, transparent); color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.55; }
.dsh-rules-docnote > svg { flex: none; margin-top: 1px; color: var(--dsw-alias-state-warn-primary); }
.dsh-rules-docnote strong { color: var(--dsw-alias-label-primary); font-weight: 600; }
.dsh-rules-docbody { display: flex; flex: 1 1 0; flex-direction: column; min-width: 0; min-height: 0; }

/* 代码视图：行号槽 + 当前行条 + 隐藏测量层 */
.dsh-rules-codeview { --dsh-rules-lh: 22px; --dsh-rules-pad-y: 12px; --dsh-gutter-ch: 3; position: relative; display: flex; flex: 1 1 0; min-width: 0; min-height: 0; overflow: hidden; }
.dsh-rules-lineband { position: absolute; top: calc(var(--dsh-rules-pad-y) + var(--dsh-band-offset, 0) * var(--dsh-rules-lh)); left: 0; right: 0; z-index: 0; height: calc(var(--dsh-band-rows, 1) * var(--dsh-rules-lh)); border-top: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 6%, transparent); pointer-events: none; }
.dsh-rules-gutter { position: relative; z-index: 2; flex: none; box-sizing: border-box; width: calc(var(--dsh-gutter-ch) * 1ch + 20px); padding: var(--dsh-rules-pad-y) 0 44px; overflow: hidden; border-right: 1px solid var(--dsh-rules-line); background: color-mix(in srgb, var(--dsw-alias-bg-base) 46%, transparent); font-family: var(--dsh-rules-mono); font-size: 11px; user-select: none; }
.dsh-rules-gutter-inner { will-change: transform; }
.dsh-rules-gutter-row { display: block; height: calc(var(--dsh-rows, 1) * var(--dsh-rules-lh)); padding: 0 7px 0 4px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; line-height: var(--dsh-rules-lh); text-align: right; opacity: .55; }
.dsh-rules-gutter-row[data-active=true] { color: var(--dsw-alias-brand-primary); font-weight: 600; opacity: 1; }
.dsh-rules-codearea { position: relative; z-index: 1; display: flex; flex: 1 1 auto; min-width: 0; min-height: 0; }
.dsh-rules-textarea { display: block; flex: 1 1 auto; box-sizing: border-box; width: 100%; height: 100%; min-height: 0; margin: 0; padding: var(--dsh-rules-pad-y) 12px 44px 10px; overflow: auto; border: 0; border-radius: 0; outline: none; background: transparent; color: var(--dsw-alias-label-primary); font-family: var(--dsh-rules-mono); font-size: 13px; line-height: var(--dsh-rules-lh); tab-size: 2; caret-color: var(--dsw-alias-brand-primary); scrollbar-gutter: stable; resize: none; }
.dsh-rules-textarea::placeholder { color: var(--dsw-alias-label-secondary); opacity: .8; }
.dsh-rules-mirror { position: absolute; top: 0; left: -10000px; z-index: -1; box-sizing: border-box; padding: var(--dsh-rules-pad-y) 12px 0 10px; color: transparent; font-family: var(--dsh-rules-mono); font-size: 13px; line-height: var(--dsh-rules-lh); tab-size: 2; white-space: pre-wrap; overflow-wrap: break-word; word-break: break-word; visibility: hidden; pointer-events: none; }
.dsh-rules-mirror-row { display: block; min-height: var(--dsh-rules-lh); }

/* 状态栏 */
.dsh-rules-statusbar { display: flex; align-items: center; flex: none; flex-wrap: wrap; gap: 4px 10px; padding: 4px 11px 5px; border-top: 1px solid var(--dsh-rules-line); background: color-mix(in srgb, var(--dsw-alias-bg-base) 40%, transparent); color: var(--dsw-alias-label-secondary); font-size: 10.5px; line-height: 1.5; }
.dsh-rules-stat { display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.dsh-rules-stat[data-tone=warn] { color: var(--dsw-alias-state-warn-primary); font-weight: 600; }
.dsh-rules-stat[data-tone=ok] { color: var(--dsw-alias-state-success-primary); }
.dsh-rules-statusbar-right { display: flex; align-items: center; gap: 10px; margin-left: auto; }

/* 删除确认弹层 */
.dsh-rules-scrim { position: absolute; inset: 0; z-index: 30; display: grid; place-items: center; padding: 16px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 26%, transparent); }
.dsh-rules-dialog { box-sizing: border-box; width: min(400px, 100%); max-height: 100%; overflow-y: auto; padding: 15px 16px 13px; border: 1px solid var(--dsh-rules-line); border-radius: 13px; background: var(--dsw-alias-bg-layer-1); box-shadow: 0 18px 44px color-mix(in srgb, var(--dsw-alias-label-primary) 22%, transparent); }
.dsh-rules-dialog-head { display: flex; align-items: flex-start; gap: 10px; }
.dsh-rules-dialog-icon { display: grid; place-items: center; flex: none; width: 30px; height: 30px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 28%, var(--dsh-rules-line)); border-radius: 9px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent); color: var(--dsw-alias-state-error-primary); }
.dsh-rules-dialog-title { margin: 1px 0 0; color: var(--dsw-alias-label-primary); font-size: 13.5px; font-weight: 650; }
.dsh-rules-dialog-body { margin: 8px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.65; }
.dsh-rules-dialog-path { display: block; margin-top: 6px; padding: 5px 7px; overflow-wrap: anywhere; border: 1px solid var(--dsh-rules-line); border-radius: 7px; background: color-mix(in srgb, var(--dsw-alias-bg-base) 60%, transparent); color: var(--dsw-alias-label-primary); font-family: var(--dsh-rules-mono); font-size: 10px; line-height: 1.5; }
.dsh-rules-dialog-actions { display: flex; justify-content: flex-end; gap: 6px; margin-top: 13px; }
.dsh-rules-btn--danger { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); color: var(--dsw-alias-state-error-primary); }
.dsh-rules-btn--danger:hover:not(:disabled) { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 56%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 17%, transparent); }

/* 新建卡片：四个候选的中文释义 */
.dsh-rules-choice-note { display: block; margin-top: 2px; color: var(--dsw-alias-label-secondary); font-size: 10.5px; line-height: 1.55; }
.dsh-rules-choice[data-selected=true] .dsh-rules-choice-note { color: color-mix(in srgb, var(--dsw-alias-label-primary) 84%, transparent); }
.dsh-rules-createhint { display: flex; align-items: flex-start; gap: 6px; margin: 11px 0 0; padding: 7px 9px; border: 1px dashed color-mix(in srgb, var(--dsw-alias-brand-primary) 24%, var(--dsh-rules-line)); border-radius: 9px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 5%, transparent); color: var(--dsw-alias-label-secondary); font-size: 10.5px; line-height: 1.6; }
.dsh-rules-createhint > svg { flex: none; margin-top: 1px; color: var(--dsw-alias-brand-primary); }

@container rules-frame (max-width: 690px) {
  .dsh-rules-dochead { padding: 7px 9px; }
  .dsh-rules-doc-sub { display: none; }
  .dsh-rules-gutter { width: calc(var(--dsh-gutter-ch) * 1ch + 15px); }
  .dsh-rules-statusbar { padding: 4px 9px; }
  .dsh-rules-statusbar-right { display: none; }
  .dsh-rules-filelist { margin-left: 9px; padding-left: 7px; }
  .dsh-rules-file-row::before { left: -7px; width: 5px; }
  .dsh-rules-group-desc { margin-left: 22px; }
  .dsh-rules-group-warning { margin-left: 22px; }
  .dsh-rules-file { min-height: 32px; }
}

@media (pointer: coarse) {
  .dsh-rules-file { min-height: 40px; }
  .dsh-rules-file-del { width: 28px; height: 28px; opacity: 1; }
  .dsh-rules-modetab { min-height: 30px; padding: 2px 10px; }
  .dsh-rules-textarea { font-size: 16px; }
  .dsh-rules-mirror { font-size: 16px; }
}

/* ---- 章节折叠 ---- */
.dsh-rules-update { width: min(430px, 100%); }
.dsh-rules-update-icon { color: var(--dsw-alias-brand-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, var(--dsh-rules-line)); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, transparent); }
.dsh-rules-update-sum { margin: 5px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.5; }
.dsh-rules-update-body { margin: 9px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.65; }
.dsh-rules-update-error { color: var(--dsw-alias-state-error-primary); }
.dsh-rules-update-ok { color: var(--dsw-alias-state-success-primary); font-weight: 600; }
.dsh-rules-update-notes { margin: 10px 0 0; padding: 8px 10px; border: 1px solid var(--dsh-rules-line); border-radius: 9px; background: color-mix(in srgb, var(--dsw-alias-bg-base) 60%, transparent); color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.6; }
.dsh-rules-update-notes > strong { display: block; margin-bottom: 4px; color: var(--dsw-alias-label-primary); font-size: 11px; font-weight: 650; }
.dsh-rules-update-notes ul { margin: 0; padding-left: 16px; }
.dsh-rules-update-notes li + li { margin-top: 2px; }
.dsh-rules-update-foot { margin: 10px 0 0; color: var(--dsw-alias-label-secondary); font-size: 10.5px; line-height: 1.55; opacity: .85; }
.dsh-rules-fold { display: block; margin: 14px 0 0; }
.dsh-rules-fold:first-child { margin-top: 0; }
.dsh-rules-fold-head { display: flex; align-items: baseline; gap: 4px; min-width: 0; }
.dsh-rules-fold-head > h1, .dsh-rules-fold-head > h2, .dsh-rules-fold-head > h3, .dsh-rules-fold-head > h4, .dsh-rules-fold-head > h5, .dsh-rules-fold-head > h6 { flex: 1 1 auto; min-width: 0; margin: 0; }
.dsh-rules-fold-toggle { appearance: none; -webkit-appearance: none; display: inline-flex; align-items: center; justify-content: center; flex: none; width: 18px; height: 18px; align-self: center; margin-left: -4px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; transition: transform 120ms ease, color 120ms ease, background-color 120ms ease; }
.dsh-rules-fold-toggle:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 9%, transparent); color: var(--dsw-alias-label-primary); }
.dsh-rules-fold-toggle:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dsh-rules-fold[data-collapsed='true'] .dsh-rules-fold-toggle { transform: rotate(-90deg); }
.dsh-rules-fold-note { flex: none; align-self: center; padding: 1px 7px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 999px; color: var(--dsw-alias-label-secondary); font-size: 10.5px; line-height: 1.6; }
.dsh-rules-fold-body { display: block; }
.dsh-rules-fold[data-collapsed='true'] { opacity: .92; }
@media (pointer: coarse) {
  .dsh-rules-fold-toggle { width: 26px; height: 26px; }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-rules-fold-toggle { transition: none; }
}

/* ---- v1.7 编辑器工具栏 / 表格对话框 ---- */
.dsh-rules-editorbar { display: flex; flex: none; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding: 8px 10px 7px; border-bottom: 1px solid var(--dsw-alias-border-l1); background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 78%, var(--dsw-alias-bg-base)); }
.dsh-rules-tool-group { display: inline-flex; align-items: center; gap: 5px; min-width: 0; }
.dsh-rules-tool-label { flex: none; color: var(--dsw-alias-label-secondary); font-size: 10.5px; font-weight: 600; letter-spacing: .02em; }
.dsh-rules-tool-btn { appearance: none; -webkit-appearance: none; display: inline-flex; align-items: center; flex: none; min-height: 24px; padding: 2px 9px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 11.5px; line-height: 1.5; cursor: pointer; transition: border-color 120ms ease, background-color 120ms ease, color 120ms ease; }
.dsh-rules-tool-btn:hover:not(:disabled) { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 46%, var(--dsw-alias-border-l2)); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-base)); color: var(--dsw-alias-brand-primary); }
.dsh-rules-tool-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-rules-tool-btn:disabled { opacity: .5; cursor: default; }
.dsh-rules-table-dialog { width: min(340px, 100%); }
.dsh-rules-table-fields { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
.dsh-rules-table-field { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.dsh-rules-table-field-label { color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 550; }
.dsh-rules-table-input { width: 110px; box-sizing: border-box; padding: 5px 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; }
.dsh-rules-table-input:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
@container rules-frame (max-width: 690px) {
  .dsh-rules-editorbar { padding: 7px 9px 6px; }
}
@media (pointer: coarse) {
  .dsh-rules-tool-btn { min-height: 30px; padding: 3px 11px; }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-rules-tool-btn { transition: none; }
}

`

    function RulesPanel({ sessionId, rpc, t }) {
      const [catalog, setCatalog] = useState(null)
      const [loadError, setLoadError] = useState(null)
      const [actionError, setActionError] = useState(null)
      const [notice, setNotice] = useState(null)
      const [busy, setBusy] = useState(null)
      const [selected, setSelected] = useState({ scope: null, path: null })
      const [drafts, setDrafts] = useState({})
      const [creating, setCreating] = useState(null)
      const [createChoice, setCreateChoice] = useState({})
      const prefs = readPrefs()
      const prefCollapsed = prefs.collapsed !== null && typeof prefs.collapsed === 'object' ? prefs.collapsed : {}
      const [collapsed, setCollapsed] = useState({ global: prefCollapsed.global === true, project: prefCollapsed.project === true })
      const [mode, setMode] = useState(prefs.mode === 'read' ? 'read' : 'edit')
      const [caret, setCaret] = useState({ line: 1, column: 1 })
      const [foldedSections, setFoldedSections] = useState({})
      const [rows, setRows] = useState([])
      const [pendingDelete, setPendingDelete] = useState(null)
      const [updateView, setUpdateView] = useState(null)
      const [localVersion, setLocalVersion] = useState(BUILTIN_VERSION)
      const [updateState, setUpdateState] = useState('idle') // idle | checking | latest | available | error
      const [summarize, setSummarize] = useState({ status: 'idle', phase: '' })
      const [tableDialog, setTableDialog] = useState(null) // { rows, cols } while open
      const pendingCaret = useRef(null)
      const areaRef = useRef(null)
      const gutterRef = useRef(null)
      const mirrorRef = useRef(null)
      const deleteButtonRef = useRef(null)
      const scrollRef = useRef(0)
      const loadSeq = useRef(0)
      const loadAbort = useRef(null)
      const mounted = useRef(true)

      const entries = catalog === null ? [] : ['global', 'project'].flatMap(scope => catalog[scope].files.map(file => ({ scope, file })))
      const activeEntry = entries.find(entry => entry.scope === selected.scope && entry.file.path === selected.path) ?? entries[0] ?? null
      const activeFile = activeEntry === null ? null : activeEntry.file
      const activeScope = activeEntry === null ? null : activeEntry.scope
      const activeKey = activeEntry === null ? null : draftKey(activeEntry.scope, activeEntry.file.path)
      const activeDraft = activeKey === null ? undefined : drafts[activeKey]
      const activeDirty = activeEntry !== null && activeDraft !== undefined && activeDraft.content !== activeEntry.file.content
      const activeContent = activeDraft !== undefined && activeDraft !== null
        ? activeDraft.content
        : (activeEntry !== null && typeof activeEntry.file.content === 'string' ? activeEntry.file.content : '')
      const effectiveMode = activeFile !== null && activeFile.readOnly === true ? 'read' : mode
      const dirtyKeys = catalog === null ? [] : Object.keys(drafts).filter((key) => {
        const cut = key.indexOf('\u0000')
        const scope = key.slice(0, cut)
        const path = key.slice(cut + 1)
        const file = catalog[scope].files.find(item => item.path === path)
        return file !== undefined && drafts[key].content !== file.content
      })
      const dirtyCount = dirtyKeys.length

      function reconcileSelection(nextCatalog, focus) {
        setSelected((previous) => {
          const wanted = focus ?? previous
          if (wanted.scope !== null && wanted.scope !== undefined && nextCatalog[wanted.scope]?.files.some(file => file.path === wanted.path)) {
            return { scope: wanted.scope, path: wanted.path }
          }
          for (const scope of ['global', 'project']) {
            const first = nextCatalog[scope].files[0]
            if (first !== undefined) return { scope, path: first.path }
          }
          return { scope: null, path: null }
        })
      }

      async function load(resetDrafts) {
        const seq = ++loadSeq.current
        if (loadAbort.current) loadAbort.current.abort()
        const controller = new AbortController()
        loadAbort.current = controller
        setBusy('load')
        setLoadError(null)
        setActionError(null)
        try {
          const next = await rpc('list', { sessionId }, controller.signal)
          if (seq !== loadSeq.current || controller.signal.aborted || !mounted.current) return
          setCatalog(next)
          reconcileSelection(next, null)
          if (resetDrafts) {
            setDrafts({})
            setCreating(null)
            setCreateChoice({})
          }
          setNotice(null)
        } catch (error) {
          if (seq !== loadSeq.current || controller.signal.aborted || !mounted.current) return
          setLoadError(error)
        } finally {
          if (seq === loadSeq.current && mounted.current) setBusy(current => current === 'load' ? null : current)
        }
      }

      useEffect(() => {
        mounted.current = true
        setCatalog(null)
        setSelected({ scope: null, path: null })
        setDrafts({})
        setCreating(null)
        setCreateChoice({})
        setActionError(null)
        setLoadError(null)
        setNotice(null)
        void load(true)
        return () => {
          mounted.current = false
          loadSeq.current += 1
          if (loadAbort.current) loadAbort.current.abort()
        }
      }, [sessionId])

      // Read the plugin's own version and silently check the repository once on mount.
      // The result colours the "检查更新" button so the user sees the state without
      // having to open the dialog. Failures leave the button in its neutral state.
      useEffect(() => {
        let alive = true
        Promise.resolve(rpc('version', {}))
          .then(result => { if (alive && result && typeof result.version === 'string') setLocalVersion(result.version) })
          .catch(() => { /* the badge is baked in; this RPC is only a refinement */ })
        setUpdateState('checking')
        Promise.resolve(rpc('update-check', {}))
          .then(result => {
            if (!alive) return
            if (result && typeof result.latest === 'string') setLocalVersion(prev => prev && prev !== '0.0.0' ? prev : result.current)
            setUpdateState(result && result.hasUpdate ? 'available' : 'latest')
          })
          .catch(() => { if (alive) setUpdateState('error') })
        return () => { alive = false }
      }, [])

      useEffect(() => {
        if (notice === null) return undefined
        const timer = setTimeout(() => setNotice(null), 4500)
        return () => clearTimeout(timer)
      }, [notice])

      useEffect(() => {
        if (dirtyCount === 0) return undefined
        const warn = (event) => {
          event.preventDefault()
          event.returnValue = ''
        }
        window.addEventListener('beforeunload', warn)
        return () => window.removeEventListener('beforeunload', warn)
      }, [dirtyCount])

      /* ---- v1.5: one-click rules summarization (project scope only) ---- */
      const summarizePoll = useRef(null)
      const summarizeKey = useRef(null)

      function clearSummarizePolling() {
        if (summarizePoll.current !== null) {
          clearInterval(summarizePoll.current)
          summarizePoll.current = null
        }
      }

      function applySummaryResult(content) {
        const file = activeFile
        const scope = activeScope
        if (!file || scope !== 'project') return
        editDraft(scope, file, typeof content === 'string' ? content : '')
        setNotice({ text: t('summarizeDone') })
        chooseMode('edit')
      }

      function watchSummarize(key) {
        clearSummarizePolling()
        summarizePoll.current = setInterval(async () => {
          if (summarizeKey.current !== key) {
            clearSummarizePolling()
            return
          }
          try {
            const status = await rpc('summarize-status', { sessionId, path: key })
            if (!status || summarizeKey.current !== key) return
            if (status.status === 'completed') {
              clearSummarizePolling()
              setSummarize({ status: 'idle', phase: '' })
              applySummaryResult(status.content)
            } else if (status.status === 'failed' || status.status === 'cancelled') {
              clearSummarizePolling()
              setSummarize({ status: 'idle', phase: '' })
              if (status.status === 'failed') setActionError(Object.assign(new Error(status.error || t('summarizeFailed')), { code: 'rules-panel/summarize-failed' }))
              else setNotice({ text: t('summarizeCancelled') })
            } else {
              setSummarize({ status: 'running', phase: status.phase || '' })
            }
          } catch {
            /* transient poll failure: keep the timer, never break the panel */
          }
        }, 1200)
      }

      async function startSummarizeNow() {
        const file = activeFile
        if (!file || activeScope !== 'project' || file.readOnly === true || busy !== null) return
        const key = file.path
        setActionError(null)
        setSummarize({ status: 'running', phase: t('summarizeStarting') })
        try {
          const result = await rpc('summarize-start', { sessionId, scope: 'project', path: key })
          summarizeKey.current = key
          if (result && result.status === 'completed') {
            setSummarize({ status: 'idle', phase: '' })
            applySummaryResult(result.content)
            return
          }
          watchSummarize(key)
        } catch (error) {
          setSummarize({ status: 'idle', phase: '' })
          setActionError(error)
        }
      }

      async function cancelSummarizeNow() {
        const key = summarizeKey.current
        if (!key) return
        clearSummarizePolling()
        setSummarize({ status: 'idle', phase: '' })
        try {
          await rpc('summarize-cancel', { sessionId, path: key })
        } catch {
          /* cancellation is best-effort */
        }
      }

      useEffect(() => () => clearSummarizePolling(), [])

      function requestReload() {
        if (busy) return
        if (dirtyCount > 0 && !window.confirm(t('confirmDiscard'))) return
        setDrafts({})
        setCreating(null)
        setCreateChoice({})
        setActionError(null)
        setNotice(null)
        void load(true)
      }

      function pickFile(scope, file) {
        if (busy) return
        if (activeEntry?.scope === scope && activeEntry.file.path === file.path && creating === null) return
        setActionError(null)
        setSelected({ scope, path: file.path })
        setCreating(null)
      }

      function editDraft(scope, file, value) {
        const key = draftKey(scope, file.path)
        setDrafts((previous) => {
          const next = { ...previous }
          if (value === file.content) delete next[key]
          else next[key] = { content: value, baseRevision: file.revision }
          return next
        })
      }

      function resetDraft(scope, file) {
        const key = draftKey(scope, file.path)
        setDrafts((previous) => {
          if (!(key in previous)) return previous
          const next = { ...previous }
          delete next[key]
          return next
        })
        setActionError(null)
      }

      async function save(scope) {
        const file = activeFile
        if (!file || scope !== activeScope || busy) return
        const key = draftKey(scope, file.path)
        const draft = drafts[key]
        if (!draft || draft.content === file.content) return
        setBusy('save:' + scope)
        setActionError(null)
        setNotice(null)
        try {
          const result = await rpc('save', {
            sessionId,
            scope,
            path: file.path,
            content: draft.content,
            revision: draft.baseRevision,
          })
          if (!mounted.current) return
          setCatalog(result.catalog)
          reconcileSelection(result.catalog, { scope, path: result.focusPath })
          setDrafts((previous) => {
            if (!(key in previous)) return previous
            const next = { ...previous }
            delete next[key]
            return next
          })
          setNotice({ text: fmt(t('savedToast'), { path: file.label }) })
        } catch (error) {
          if (mounted.current) setActionError(error)
        } finally {
          if (mounted.current) setBusy(current => current === 'save:' + scope ? null : current)
        }
      }

      function startCreate(scope) {
        const options = catalog?.[scope]?.creatable ?? []
        if (busy || options.length === 0) return
        setActionError(null)
        setNotice(null)
        setCreating(scope)
        setCreateChoice((previous) => ({
          ...previous,
          [scope]: previous[scope] && options.some(option => option.path === previous[scope]) ? previous[scope] : options[0].path,
        }))
      }

      async function createFile(scope) {
        if (!catalog || busy) return
        const options = catalog[scope].creatable
        const path = createChoice[scope] && options.some(option => option.path === createChoice[scope]) ? createChoice[scope] : (options[0]?.path ?? '')
        if (!path) return
        const target = options.find(option => option.path === path)
        setBusy('create:' + scope)
        setActionError(null)
        setNotice(null)
        try {
          const result = await rpc('create', { sessionId, scope, path })
          if (!mounted.current) return
          setCatalog(result.catalog)
          reconcileSelection(result.catalog, { scope, path: result.focusPath })
          setCreating(null)
          setCreateChoice((previous) => ({ ...previous, [scope]: undefined }))
          setNotice({ text: fmt(t('createdToast'), { path: target ? target.label : path }) })
        } catch (error) {
          if (mounted.current) setActionError(error)
        } finally {
          if (mounted.current) setBusy(current => current === 'create:' + scope ? null : current)
        }
      }

      const banner = (kind, text, dismiss) => h('div', {
        key: kind,
        className: 'dsh-rules-banner dsh-rules-banner--' + kind,
        role: kind === 'error' ? 'alert' : 'status',
      },
      h('span', { className: 'dsh-rules-banner-icon' }, h(Icon, { name: kind === 'error' ? 'alert' : 'check' })),
      h('span', null, text),
      h('button', { type: 'button', className: 'dsh-rules-banner-close', 'aria-label': t('dismiss'), title: t('dismiss'), onClick: dismiss }, '×'))

      function renderSidebar() {
        return h('aside', { className: 'dsh-rules-sidebar', 'aria-label': t('menuTitle') },
          h('div', { className: 'dsh-rules-side-head' },
            h('h3', { className: 'dsh-rules-side-title' }, t('menuTitle')),
            h('span', { className: 'dsh-rules-side-count' }, fmt(t('summaryCounts'), { global: catalog.global.files.length, project: catalog.project.files.length }))),
          h('div', { className: 'dsh-rules-side-scroll' }, ['global', 'project'].map(scope => renderSidebarGroup(scope))),
          h('div', { className: 'dsh-rules-side-foot' },
            h('span', { className: 'dsh-rules-side-foot-label' }, t('workspaceLabel')),
            h('span', { className: 'dsh-rules-side-foot-name', title: catalog.session.cwd }, basenameOf(catalog.session.cwd))))
      }

      function renderSidebarGroup(scope) {
        const data = catalog[scope]
        const files = data.files
        const options = data.creatable
        const title = t(scope === 'global' ? 'globalTitle' : 'projectTitle')
        const totalBytes = files.reduce((sum, file) => sum + file.size, 0)
        const createActive = creating === scope
        const titleId = 'dsh-rules-group-' + scope
        const bodyId = 'dsh-rules-group-body-' + scope
        const isCollapsed = collapsed[scope] === true
        const budgetText = fmt(t('budgetWarning'), { size: formatBytes(totalBytes), budget: formatBytes(catalog.budget.maxBytes) })
        return h('section', {
          key: scope,
          className: 'dsh-rules-group',
          'data-scope': scope,
          'data-collapsed': isCollapsed ? 'true' : 'false',
          'aria-labelledby': titleId,
        },
        h('div', { className: 'dsh-rules-group-head' },
          h('button', {
            type: 'button',
            className: 'dsh-rules-group-toggle',
            'aria-expanded': isCollapsed ? 'false' : 'true',
            'aria-controls': bodyId,
            title: isCollapsed ? t('expandHint') : t('collapseHint'),
            onClick: () => toggleGroup(scope),
          },
          h('span', { className: 'dsh-rules-chevron', 'aria-hidden': true }, h(Icon, { name: 'chevron', size: 12 })),
          h('span', { className: 'dsh-rules-group-icon' }, h(Icon, { name: scope === 'global' ? 'globe' : 'folder', size: 13 })),
          h('h4', { id: titleId, className: 'dsh-rules-group-name' }, title),
          h('span', { className: 'dsh-rules-group-count', title: fmt(t('scopeCount'), { count: files.length }) }, files.length))),
        isCollapsed
          ? null
          : h('div', { className: 'dsh-rules-group-body', id: bodyId },
            h('p', { className: 'dsh-rules-group-desc' }, t(scope === 'global' ? 'globalDesc' : 'projectDesc')),
            totalBytes > catalog.budget.maxBytes
              ? h('div', { className: 'dsh-rules-group-warning', role: 'status', title: budgetText },
                h(Icon, { name: 'alert', size: 12 }),
                h('span', null, budgetText))
              : null,
            files.length > 0
              ? h('div', { className: 'dsh-rules-filelist' }, files.map(file => renderFileRow(scope, file, createActive)))
              : h('div', { className: 'dsh-rules-group-empty' }, t(scope === 'global' ? 'groupEmptyGlobal' : 'groupEmptyProject')),
            h('button', {
              type: 'button',
              className: 'dsh-rules-group-add',
              'data-active': createActive ? 'true' : 'false',
              disabled: busy !== null || options.length === 0,
              title: options.length === 0 ? t('noMoreCandidates') : t(scope === 'global' ? 'newGlobal' : 'newProject'),
              onClick: () => startCreate(scope),
            }, h(Icon, { name: 'plus', size: 13 }), t(scope === 'global' ? 'newGlobal' : 'newProject'))))
      }

      function renderFileRow(scope, file, createActive) {
        const isActive = !createActive && activeEntry !== null && activeEntry.scope === scope && activeEntry.file.path === file.path
        const key = draftKey(scope, file.path)
        const dirty = drafts[key] !== undefined && drafts[key].content !== file.content
        const deleteLabel = fmt(t('deleteFile'), { name: file.name })
        return h('div', {
          key: file.path,
          className: 'dsh-rules-file-row',
          'data-active': isActive ? 'true' : 'false',
          'data-scope': scope,
        },
        h('button', {
          type: 'button',
          className: 'dsh-rules-file',
          'data-active': isActive ? 'true' : 'false',
          'aria-current': isActive ? 'page' : undefined,
          disabled: busy !== null,
          title: file.path,
          onClick: () => pickFile(scope, file),
        },
        h('span', { className: 'dsh-rules-file-icon' }, h(Icon, { name: 'rules', size: 15 })),
        h('span', { className: 'dsh-rules-file-text' },
          h('span', { className: 'dsh-rules-file-name' }, file.name),
          h('span', { className: 'dsh-rules-file-sub' }, locationLabel(file, scope, t))),
        dirty ? h('span', { className: 'dsh-rules-file-dot', title: t('statusDirty'), 'aria-hidden': true }) : null,
        file.readOnly ? h('span', { className: 'dsh-rules-file-lock', title: t('statusReadOnly'), 'aria-hidden': true }, h(Icon, { name: 'lock', size: 12 })) : null),
        file.readOnly
          ? null
          : h('button', {
            type: 'button',
            className: 'dsh-rules-file-del',
            disabled: busy !== null,
            title: deleteLabel,
            'aria-label': deleteLabel,
            onClick: (event) => {
              event.stopPropagation()
              askDelete(scope, file)
            },
          }, h(Icon, { name: 'trash', size: 12 })))
      }

      function renderCreateView() {
        const scope = creating
        const options = catalog[scope].creatable
        const choice = options.some(option => option.path === createChoice[scope]) ? createChoice[scope] : (options[0]?.path ?? '')
        const working = busy === 'create:' + scope
        return h('div', { className: 'dsh-rules-create-stage' },
          h('form', {
            className: 'dsh-rules-createcard',
            'aria-labelledby': 'dsh-rules-create-title',
            onSubmit: (event) => {
              event.preventDefault()
              void createFile(scope)
            },
          },
          h('div', { className: 'dsh-rules-createhead' },
            h('span', { className: 'dsh-rules-create-icon' }, h(Icon, { name: scope === 'global' ? 'globe' : 'folder', size: 17 })),
            h('div', { className: 'dsh-rules-create-text' },
              h('h3', { id: 'dsh-rules-create-title', className: 'dsh-rules-create-title' }, t(scope === 'global' ? 'createGlobalTitle' : 'createProjectTitle')),
              h('p', { className: 'dsh-rules-create-desc' }, t(scope === 'global' ? 'createGlobalHint' : 'createProjectHint')))),
          h('fieldset', { className: 'dsh-rules-choices', disabled: busy !== null },
            h('legend', { className: 'dsh-rules-sr' }, t('chooseName')),
            options.map(option => {
              const noteKey = CREATE_NOTES[basenameOf(option.path)]
              return h('label', {
                key: option.path,
                className: 'dsh-rules-choice',
                'data-selected': choice === option.path ? 'true' : 'false',
                'data-name': basenameOf(option.path),
              },
              h('input', {
                type: 'radio',
                name: 'dsh-rules-create-' + scope,
                value: option.path,
                checked: choice === option.path,
                disabled: busy !== null,
                onChange: () => {
                  const value = option.path
                  setCreateChoice(previous => ({ ...previous, [scope]: value }))
                },
              }),
              h('span', { className: 'dsh-rules-choice-text' },
                h('span', { className: 'dsh-rules-choice-label' }, option.name),
                h('span', { className: 'dsh-rules-choice-path' }, option.path),
                noteKey === undefined ? null : h('span', { className: 'dsh-rules-choice-note', 'data-note': noteKey }, t(noteKey))))
            })),
          scope === 'project'
            ? h('p', { className: 'dsh-rules-createhint' },
              h(Icon, { name: 'rules', size: 12 }),
              h('span', null, fmt(t('createHint'), { dsh: '~/.dsh', agents: '~/.agents' })))
            : null,
          h('div', { className: 'dsh-rules-createactions' },
            h('button', { type: 'button', className: 'dsh-rules-btn dsh-rules-btn--quiet', disabled: working, onClick: () => setCreating(null) }, t('cancel')),
            h('button', { type: 'submit', className: 'dsh-rules-btn dsh-rules-btn--primary', disabled: busy !== null || !choice }, working ? t('creating') : t('createConfirm')))))
      }      function renderDoc() {
        const file = activeFile
        const dirty = activeDirty
        const saving = busy === 'save:' + activeScope
        const readOnly = file.readOnly === true
        const lines = splitLines(activeContent)
        const chars = Array.from(activeContent).length
        const current = caret.line > lines.length ? lines.length : caret.line
        const gutterDigits = Math.max(2, String(lines.length).length)
        const offsets = []
        let offset = 0
        for (let index = 0; index < lines.length; index += 1) {
          offsets.push(offset)
          offset += rows[index] === undefined ? 1 : rows[index]
        }
        const bandRows = rows[current - 1] === undefined ? 1 : rows[current - 1]
        let note = t('readOnlyUtf8')
        if (file.readOnlyCode === 'symlink') note = t('readOnlySymlink')
        else if (file.readOnlyCode === 'too-large') note = t('readOnlyTooLarge')
        return h('section', { className: 'dsh-rules-doc', 'data-mode': effectiveMode, 'aria-label': fmt(t('editorAria'), { path: file.label }) },
          h('div', { className: 'dsh-rules-dochead' },
            h('div', { className: 'dsh-rules-doc-id' },
              h('span', { className: 'dsh-rules-doc-idicon' }, h(Icon, { name: 'rules', size: 16 })),
              h('div', { className: 'dsh-rules-doc-idtext' },
                h('div', { className: 'dsh-rules-doc-titlerow' },
                  h('h3', { className: 'dsh-rules-doc-title' }, file.name),
                  h('span', { className: 'dsh-rules-scope-badge', 'data-scope': activeScope }, t(activeScope === 'global' ? 'tagGlobal' : 'tagProject')),
                  h('span', { className: 'dsh-rules-status', 'data-tone': readOnly ? 'muted' : dirty ? 'warn' : 'ok', role: 'status' }, readOnly ? t('stateReadOnly') : dirty ? t('stateUnsaved') : t('stateSaved'))),
                h('code', { className: 'dsh-rules-doc-sub', title: file.path }, file.path))),
            h('div', { className: 'dsh-rules-dochead-right' },
              activeScope === 'project' && !readOnly && summarize.status !== 'running'
                ? h('button', {
                  type: 'button',
                  className: 'dsh-rules-btn dsh-rules-btn--quiet dsh-rules-summarize-btn',
                  'data-action': 'summarize',
                  disabled: busy !== null || summarize.status === 'running',
                  title: t('summarizeTitle'),
                  onClick: () => { void startSummarizeNow() },
                }, h(Icon, { name: 'rules', size: 13 }), t('summarizeBtn'))
                : null,
              h('div', { className: 'dsh-rules-modetabs', role: 'group', 'aria-label': t('modeSwitchLabel') },
                h('button', {
                  type: 'button',
                  className: 'dsh-rules-modetab',
                  'data-active': effectiveMode === 'edit' ? 'true' : 'false',
                  'aria-pressed': effectiveMode === 'edit' ? 'true' : 'false',
                  disabled: readOnly || busy !== null,
                  title: readOnly ? t('stateReadOnly') : t('modeEditHint'),
                  onClick: () => chooseMode('edit'),
                }, h(Icon, { name: 'edit', size: 12 }), t('modeEdit')),
                h('button', {
                  type: 'button',
                  className: 'dsh-rules-modetab',
                  'data-active': effectiveMode === 'read' ? 'true' : 'false',
                  'aria-pressed': effectiveMode === 'read' ? 'true' : 'false',
                  title: t('modeReadHint'),
                  onClick: () => chooseMode('read'),
                }, h(Icon, { name: 'book', size: 12 }), t('modeRead'))),
              dirty && !readOnly
                ? h('button', { type: 'button', className: 'dsh-rules-btn dsh-rules-btn--quiet', disabled: busy !== null, onClick: () => resetDraft(activeScope, file) }, t('discard'))
                : null,
              readOnly
                ? null
                : h('button', { type: 'button', className: 'dsh-rules-btn dsh-rules-btn--primary', disabled: !dirty || busy !== null, onClick: () => { void save(activeScope) } }, saving ? t('saving') : t('save')))),
          readOnly
            ? h('div', { className: 'dsh-rules-docnote', role: 'note' },
              h(Icon, { name: 'lock', size: 13 }),
              h('span', null, h('strong', null, t('readOnlyTitle')), ' ', note))
            : null,
          summarize.status === 'running'
            ? h('div', { className: 'dsh-rules-summarize-bar', role: 'status', 'data-summarize': 'running' },
              h('span', { className: 'dsh-rules-summarize-spin', 'aria-hidden': true }),
              h('span', null, fmt(t('summarizeHint'), { phase: summarize.phase })),
              h('button', {
                type: 'button',
                className: 'dsh-rules-btn dsh-rules-btn--quiet dsh-rules-summarize-cancel',
                'data-action': 'summarize-cancel',
                onClick: () => { void cancelSummarizeNow() },
              }, t('summarizeCancel')))
            : null,
          effectiveMode === 'edit'
            ? renderCodeView(file, lines, { chars, current, gutterDigits, offsets, bandRows })
            : renderReadView(file))
      }

      function renderCodeView(file, lines, view) {
        const dirty = activeDirty
        return h('div', { className: 'dsh-rules-docbody' },
          renderEditorToolbar(file),
          h('div', { className: 'dsh-rules-codeview', style: { '--dsh-gutter-ch': String(view.gutterDigits) } },
            h('div', {
              className: 'dsh-rules-lineband',
              'aria-hidden': true,
              style: {
                '--dsh-band-offset': String(view.offsets[view.current - 1] === undefined ? 0 : view.offsets[view.current - 1]),
                '--dsh-band-rows': String(view.bandRows),
              },
            }),
            h('div', { className: 'dsh-rules-gutter', 'aria-hidden': true },
              h('div', { className: 'dsh-rules-gutter-inner', ref: gutterRef },
                lines.map((line, index) => h('span', {
                  key: 'g' + index,
                  className: 'dsh-rules-gutter-row',
                  'data-active': index + 1 === view.current ? 'true' : 'false',
                  style: { '--dsh-rows': String(rows[index] === undefined ? 1 : rows[index]) },
                }, index + 1)))),
            h('div', { className: 'dsh-rules-codearea' },
              h('textarea', {
                className: 'dsh-rules-textarea',
                ref: areaRef,
                'aria-label': fmt(t('editorAria'), { path: file.label }),
                'aria-keyshortcuts': 'Control+S Meta+S Control+E Meta+E',
                title: t('tabHint'),
                value: activeContent,
                wrap: 'soft',
                spellCheck: false,
                autoCorrect: 'off',
                autoCapitalize: 'off',
                placeholder: t('editorPlaceholder'),
                readOnly: busy !== null,
                onScroll: syncScroll,
                onSelect: event => trackCaret(event.target),
                onClick: event => trackCaret(event.target),
                onKeyUp: event => trackCaret(event.target),
                onChange: (event) => {
                  editDraft(activeScope, file, event.target.value)
                  trackCaret(event.target)
                },
                onKeyDown: onEditorKeyDown,
              }),
              h('div', { className: 'dsh-rules-mirror', ref: mirrorRef, 'aria-hidden': true },
                lines.map((line, index) => h('div', { key: 'm' + index, className: 'dsh-rules-mirror-row' }, line === '' ? '\u200b' : line))))),
          h('div', { className: 'dsh-rules-statusbar' },
            h('span', { className: 'dsh-rules-stat' }, fmt(t('statsCaret'), { line: view.current, column: caret.column })),
            h('span', { className: 'dsh-rules-stat' }, fmt(t('statsLines'), { lines: lines.length })),
            h('span', { className: 'dsh-rules-stat' }, fmt(t('statsChars'), { chars: view.chars })),
            h('div', { className: 'dsh-rules-statusbar-right' },
              h('span', { className: 'dsh-rules-stat' }, 'Markdown'),
              h('span', { className: 'dsh-rules-stat' }, t('wrapNote')),
              h('span', { className: 'dsh-rules-stat' }, 'UTF-8'),
              h('span', { className: 'dsh-rules-stat', 'data-tone': dirty ? 'warn' : 'ok' }, dirty ? t('stateUnsaved') : t('stateSaved')))))
      }
      function renderReadView(file) {
        const blocks = activeContent.trim() === '' ? [] : renderMarkdown(activeContent, 'rules-preview')
        const folds = blocks.length === 0 ? [] : foldTree(blocks)
        return h('div', { className: 'dsh-rules-docbody', 'data-mode': 'read' },
          h('div', { className: 'dsh-rules-preview-scroll' }, blocks.length === 0
            ? h('div', { className: 'dsh-rules-preview-empty' },
              h('span', { className: 'dsh-rules-empty-art' }, h(Icon, { name: 'book', size: 20 })),
              h('strong', null, t('previewEmptyTitle')),
              h('p', null, t('previewEmptyBody')))
            : h('article', { className: 'dsh-rules-preview', 'aria-label': fmt(t('previewAria'), { path: file.label }) }, renderFolds(folds, String(activeKey)))),
          h('div', { className: 'dsh-rules-statusbar' },
            h('span', { className: 'dsh-rules-stat' }, fmt(t('statsLines'), { lines: splitLines(activeContent).length })),
            h('span', { className: 'dsh-rules-stat' }, fmt(t('statsChars'), { chars: Array.from(activeContent).length })),
            h('div', { className: 'dsh-rules-statusbar-right' },
              h('span', { className: 'dsh-rules-stat' }, 'Markdown'),
              h('span', { className: 'dsh-rules-stat' }, 'UTF-8'),
              h('span', { className: 'dsh-rules-stat', 'data-tone': activeDirty ? 'warn' : 'ok' }, activeDirty ? t('stateUnsaved') : t('stateSaved')))))
      }

      function renderDeleteDialog() {
        const target = pendingDelete
        const working = busy === 'delete:' + target.scope
        return h('div', {
          className: 'dsh-rules-scrim',
          'data-dsh-rules-scrim': '',
          onClick: (event) => {
            if (event.target === event.currentTarget && !working) setPendingDelete(null)
          },
        },
        h('div', {
          className: 'dsh-rules-dialog',
          role: 'alertdialog',
          'aria-modal': 'true',
          'aria-labelledby': 'dsh-rules-delete-title',
          'aria-describedby': 'dsh-rules-delete-body',
          onKeyDown: (event) => {
            if (event.key === 'Escape' && !working) {
              event.stopPropagation()
              setPendingDelete(null)
            }
          },
        },
        h('div', { className: 'dsh-rules-dialog-head' },
          h('span', { className: 'dsh-rules-dialog-icon' }, h(Icon, { name: 'trash', size: 16 })),
          h('div', null,
            h('h3', { id: 'dsh-rules-delete-title', className: 'dsh-rules-dialog-title' }, t('deleteTitle')),
            h('p', { id: 'dsh-rules-delete-body', className: 'dsh-rules-dialog-body' },
              t('deleteBody'),
              h('code', { className: 'dsh-rules-dialog-path' }, target.path)))),
        h('div', { className: 'dsh-rules-dialog-actions' },
          h('button', { type: 'button', className: 'dsh-rules-btn dsh-rules-btn--quiet', disabled: working, onClick: () => setPendingDelete(null) }, t('cancel')),
          h('button', { type: 'button', className: 'dsh-rules-btn dsh-rules-btn--danger', disabled: working, ref: deleteButtonRef, onClick: () => { void confirmDelete() } }, working ? t('deleting') : t('deleteConfirm')))))
      }
      function splitLines(value) {
        if (value === '') return ['']
        return value.replace(/\r\n?/g, '\n').split('\n')
      }

      function caretFrom(value, position) {
        const safe = typeof position === 'number' && position >= 0 ? Math.min(position, value.length) : 0
        const before = value.slice(0, safe)
        return { line: before.split('\n').length, column: safe - before.lastIndexOf('\n') }
      }

      function trackCaret(area) {
        if (!area || typeof area.value !== 'string') return
        const next = caretFrom(area.value, typeof area.selectionStart === 'number' ? area.selectionStart : 0)
        setCaret((previous) => (previous.line === next.line && previous.column === next.column ? previous : next))
      }

      /* ---- v1.7 editor toolbar: headings, indent, table dialog, lists, smart backspace ---- */
      const INDENT = '  '

      function lineStartAt(value, pos) {
        if (pos <= 0) return 0
        return value.lastIndexOf('\n', pos - 1) + 1
      }

      function lineEndAt(value, pos) {
        const next = value.indexOf('\n', pos)
        return next === -1 ? value.length : next
      }

      function lineOffsets(lines) {
        const offsets = []
        let acc = 0
        for (let index = 0; index < lines.length; index += 1) {
          offsets.push(acc)
          acc += lines[index].length + 1
        }
        return offsets
      }

      function lineIndexAt(offsets, pos) {
        let found = 0
        for (let index = 0; index < offsets.length; index += 1) {
          if (offsets[index] <= pos) found = index
        }
        return found
      }

      function readSelection() {
        const value = activeContent
        const area = areaRef.current
        let start = value.length
        let end = value.length
        try {
          if (area && typeof area.selectionStart === 'number' && typeof area.selectionEnd === 'number') {
            start = Math.max(0, Math.min(area.selectionStart, value.length))
            end = Math.max(0, Math.min(area.selectionEnd, value.length))
          }
        } catch (error) {
          start = value.length
          end = value.length
        }
        if (end < start) {
          const swap = start
          start = end
          end = swap
        }
        return { start, end }
      }

      /** Apply a content change and remember where the caret should land once React re-renders. */
      function commitEditorValue(nextValue, start, end) {
        if (activeFile === null || busy !== null) return false
        if (nextValue === activeContent) return false
        const safeStart = Math.max(0, Math.min(typeof start === 'number' ? start : nextValue.length, nextValue.length))
        const safeEnd = Math.max(safeStart, Math.min(typeof end === 'number' ? end : safeStart, nextValue.length))
        pendingCaret.current = { start: safeStart, end: safeEnd }
        setCaret(caretFrom(nextValue, safeStart))
        editDraft(activeScope, activeFile, nextValue)
        return true
      }

      function moveCaretTo(pos) {
        const value = activeContent
        const safe = Math.max(0, Math.min(typeof pos === 'number' ? pos : value.length, value.length))
        setCaret(caretFrom(value, safe))
        const area = areaRef.current
        if (!area) return
        try {
          if (typeof area.focus === 'function') area.focus()
          if (typeof area.setSelectionRange === 'function') area.setSelectionRange(safe, safe)
          else {
            area.selectionStart = safe
            area.selectionEnd = safe
          }
        } catch (error) {
          /* a textarea selection only exists in a browser */
        }
      }

      function selectionLineRange(value, start, end) {
        const lines = value.split('\n')
        const offsets = lineOffsets(lines)
        const first = lineIndexAt(offsets, start)
        let last = lineIndexAt(offsets, end)
        if (end > start && end === offsets[last] && last > first) last -= 1
        return { lines, offsets, first, last }
      }

      /** Prefix every selected line with two spaces (multi-line selection supported). */
      function indentCurrentLines() {
        if (activeFile === null || busy !== null) return
        const value = activeContent
        const { start, end } = readSelection()
        const { lines, first, last } = selectionLineRange(value, start, end)
        const changed = lines.slice()
        for (let index = first; index <= last; index += 1) changed[index] = INDENT + changed[index]
        const next = changed.join('\n')
        const newEnd = end + INDENT.length * (last - first + 1)
        commitEditorValue(next, start + INDENT.length, newEnd)
      }

      /** Indent for a heading of `level` on `lineIndex`: parent heading indent + two chars. */
      function headingIndentFor(lines, lineIndex, level) {
        if (level === 1) return 0
        for (let index = lineIndex - 1; index >= 0; index -= 1) {
          const match = /^([ \t]*)(#{1,6})[ \t]+/.exec(lines[index])
          if (match === null) continue
          if (match[2].length < level) return match[1].length + INDENT.length
        }
        return 0
      }

      /** Turn the caret line into a heading of `level`, nested under the heading above it. */
      function applyHeading(level) {
        if (activeFile === null || busy !== null) return
        const value = activeContent
        const { start, end } = readSelection()
        const lines = value.split('\n')
        const offsets = lineOffsets(lines)
        const lineIndex = lineIndexAt(offsets, start)
        const lineStart = offsets[lineIndex]
        const rawLine = lines[lineIndex]
        const lead = /^[ \t]*/.exec(rawLine)[0]
        let rest = rawLine.slice(lead.length)
        const existing = /^#{1,6}[ \t]*/.exec(rest)
        if (existing !== null) rest = rest.slice(existing[0].length)
        const indentCount = headingIndentFor(lines, lineIndex, level)
        const newLine = ' '.repeat(indentCount) + '#'.repeat(level) + ' ' + rest
        if (newLine === rawLine) return
        const changed = lines.slice()
        changed[lineIndex] = newLine
        const next = changed.join('\n')
        const delta = newLine.length - rawLine.length
        const lineLength = newLine.length
        const newStart = Math.max(lineStart, Math.min(start + delta, lineStart + lineLength))
        const newEnd = Math.max(newStart, Math.min(end + delta, lineStart + lineLength))
        commitEditorValue(next, newStart, newEnd)
      }

      function listMarker(kind, ordinal) {
        if (kind === 'ordered') return ordinal + '. '
        if (kind === 'dot') return '\u00b7 '
        return '- '
      }

      /** Parse a list line into its indent and marker, or null when the line is not a list item. */
      function parseListLine(line) {
        const ordered = /^([ \t\u3000]*)(\d+)([.)])[ \t\u3000]+(.*)$/.exec(line)
        if (ordered !== null) {
          return { indent: ordered[1], kind: 'ordered', number: Number(ordered[2]), delimiter: ordered[3], content: ordered[4] }
        }
        const bullet = /^([ \t\u3000]*)([-*+\u00b7\u2022])[ \t\u3000]+(.*)$/.exec(line)
        if (bullet !== null) {
          return { indent: bullet[1], kind: 'bullet', char: bullet[2], content: bullet[3] }
        }
        return null
      }

      /** Add or replace a list marker on every selected line. */
      function applyList(kind) {
        if (activeFile === null || busy !== null) return
        const value = activeContent
        const { start, end } = readSelection()
        const { lines, offsets, first, last } = selectionLineRange(value, start, end)
        const changed = lines.slice()
        let ordinal = 0
        for (let index = first; index <= last; index += 1) {
          const raw = changed[index]
          const indent = /^[ \t]*/.exec(raw)[0]
          let rest = raw.slice(indent.length)
          const markerMatch = /^(?:[-*+][ \t]+(?:\[[ xX]\][ \t]+)?|\d+[.)][ \t]+|\u00b7[ \t]+|\u2022[ \t]+)/.exec(rest)
          if (markerMatch !== null) rest = rest.slice(markerMatch[0].length)
          changed[index] = indent + listMarker(kind, ordinal + 1) + rest
          ordinal += 1
        }
        const next = changed.join('\n')
        if (next === value) return
        const deltaOf = index => changed[index].length - lines[index].length
        const startLine = lineIndexAt(offsets, start)
        let newEnd = end
        for (let index = first; index <= last; index += 1) newEnd += deltaOf(index)
        const newStart = Math.max(0, Math.min(start + deltaOf(startLine), next.length))
        commitEditorValue(next, newStart, Math.max(newStart, Math.min(newEnd, next.length)))
      }

      function openTableDialog() {
        if (activeFile === null || busy !== null) return
        setActionError(null)
        setTableDialog({ rows: '3', cols: '3' })
      }

      /** Build a Markdown table at the caret from the dialog's row/column counts. */
      function confirmTableDialog() {
        if (tableDialog === null || activeFile === null || busy !== null) return
        const rowsRaw = parseInt(String(tableDialog.rows), 10)
        const colsRaw = parseInt(String(tableDialog.cols), 10)
        const rows = Number.isFinite(rowsRaw) ? Math.max(1, Math.min(50, rowsRaw)) : 3
        const cols = Number.isFinite(colsRaw) ? Math.max(1, Math.min(20, colsRaw)) : 3
        const header = '| ' + Array.from({ length: cols }, (unused, index) => '列' + (index + 1)).join(' | ') + ' |'
        const separator = '| ' + Array.from({ length: cols }, () => '---').join(' | ') + ' |'
        const body = []
        for (let index = 0; index < Math.max(0, rows - 1); index += 1) {
          body.push('| ' + Array.from({ length: cols }, () => '').join(' | ') + ' |')
        }
        const block = [header, separator, ...body].join('\n')
        const value = activeContent
        const { start, end } = readSelection()
        const prefix = start > 0 && value[start - 1] !== '\n' ? '\n' : ''
        const suffix = end < value.length && value[end] !== '\n' ? '\n' : ''
        const next = value.slice(0, start) + prefix + block + suffix + value.slice(end)
        const caretPos = start + prefix.length + 2
        setTableDialog(null)
        commitEditorValue(next, caretPos, caretPos)
      }

      function renderTableDialog() {
        const dialog = tableDialog
        if (dialog === null) return null
        return h('div', {
          className: 'dsh-rules-scrim',
          'data-dsh-rules-table': '',
          onClick: (event) => { if (event.target === event.currentTarget) setTableDialog(null) },
        },
        h('div', { className: 'dsh-rules-dialog dsh-rules-table-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('tableDialogTitle') },
          h('div', { className: 'dsh-rules-dialog-head' },
            h('div', null,
              h('h3', { className: 'dsh-rules-dialog-title' }, t('tableDialogTitle')),
              h('p', { className: 'dsh-rules-dialog-body' }, t('tableDialogHint')))),
          h('div', { className: 'dsh-rules-table-fields' },
            h('label', { className: 'dsh-rules-table-field' },
              h('span', { className: 'dsh-rules-table-field-label' }, t('tableRowsLabel')),
              h('input', {
                type: 'number', min: 1, max: 50, step: 1,
                className: 'dsh-rules-table-input',
                'data-table-input': 'rows',
                value: dialog.rows,
                onChange: (event) => { const value = event.target.value; setTableDialog(previous => previous === null ? previous : { ...previous, rows: value }) },
              })),
            h('label', { className: 'dsh-rules-table-field' },
              h('span', { className: 'dsh-rules-table-field-label' }, t('tableColsLabel')),
              h('input', {
                type: 'number', min: 1, max: 20, step: 1,
                className: 'dsh-rules-table-input',
                'data-table-input': 'cols',
                value: dialog.cols,
                onChange: (event) => { const value = event.target.value; setTableDialog(previous => previous === null ? previous : { ...previous, cols: value }) },
              }))),
          h('div', { className: 'dsh-rules-dialog-actions' },
            h('button', { type: 'button', className: 'dsh-rules-btn dsh-rules-btn--quiet', 'data-table-cancel': '', onClick: () => setTableDialog(null) }, t('cancel')),
            h('button', { type: 'button', className: 'dsh-rules-btn dsh-rules-btn--primary', 'data-table-confirm': '', onClick: confirmTableDialog }, t('tableConfirm')))))
      }

      function renderEditorToolbar(file) {
        if (file.readOnly === true) return null
        const btn = (action, label, hint, onClick, extra) => h('button', {
          type: 'button',
          className: 'dsh-rules-tool-btn',
          'data-editor-action': action,
          ...(extra || {}),
          title: hint,
          'aria-label': hint,
          disabled: busy !== null,
          onClick,
        }, label)
        return h('div', { className: 'dsh-rules-editorbar', role: 'toolbar', 'aria-label': t('toolbarAria') },
          h('div', { className: 'dsh-rules-tool-group' },
            h('span', { className: 'dsh-rules-tool-label' }, t('toolGroupHeading')),
            btn('heading', t('toolH1'), t('toolH1Hint'), () => applyHeading(1), { 'data-level': '1' }),
            btn('heading', t('toolH2'), t('toolH2Hint'), () => applyHeading(2), { 'data-level': '2' }),
            btn('heading', t('toolH3'), t('toolH3Hint'), () => applyHeading(3), { 'data-level': '3' })),
          h('div', { className: 'dsh-rules-tool-group' },
            h('span', { className: 'dsh-rules-tool-label' }, t('toolGroupBlock')),
            btn('indent', t('toolIndent'), t('toolIndentHint'), indentCurrentLines),
            btn('table', t('toolTable'), t('toolTableHint'), openTableDialog)),
          h('div', { className: 'dsh-rules-tool-group' },
            h('span', { className: 'dsh-rules-tool-label' }, t('toolGroupList')),
            btn('list', t('toolListOrdered'), t('toolListOrderedHint'), () => applyList('ordered'), { 'data-list': 'ordered' }),
            btn('list', t('toolListDash'), t('toolListDashHint'), () => applyList('dash'), { 'data-list': 'dash' }),
            btn('list', t('toolListDot'), t('toolListDotHint'), () => applyList('dot'), { 'data-list': 'dot' })))
      }

      function toggleSection(key) {
        setFoldedSections((previous) => {
          const next = { ...previous }
          if (next[key] === true) delete next[key]
          else next[key] = true
          return next
        })
      }

      function foldTree(blocks) {
        const root = []
        const stack = [{ level: 0, children: root }]
        for (const node of blocks) {
          const tag = node && typeof node.type === 'string' ? node.type : ''
          const match = /^h([1-6])$/.exec(tag)
          if (!match) {
            stack[stack.length - 1].children.push({ kind: 'block', node })
            continue
          }
          const level = Number(match[1])
          while (stack.length > 1 && stack[stack.length - 1].level >= level) stack.pop()
          const section = { kind: 'section', level, heading: node, children: [] }
          stack[stack.length - 1].children.push(section)
          stack.push(section)
        }
        return root
      }

      function renderFolds(nodes, path) {
        return nodes.map((entry, index) => {
          if (entry.kind === 'block') return entry.node
          const key = path + '/' + index
          const collapsed = foldedSections[key] === true
          const count = entry.children.length
          const bodyId = 'dsh-rules-fold-' + path.replace(/[^a-zA-Z0-9]+/g, '-') + '-' + index
          const label = collapsed ? t('unfoldHint') : t('foldHint')
          return h('section', {
            key,
            className: 'dsh-rules-fold',
            'data-level': String(entry.level),
            'data-collapsed': collapsed ? 'true' : 'false',
          },
          h('div', { className: 'dsh-rules-fold-head' },
            h('button', {
              type: 'button',
              className: 'dsh-rules-fold-toggle',
              'aria-expanded': collapsed ? 'false' : 'true',
              'aria-controls': bodyId,
              'aria-label': label,
              title: label,
              onClick: () => toggleSection(key),
            }, h(Icon, { name: 'chevron', size: 12 })),
            entry.heading,
            collapsed ? h('span', { className: 'dsh-rules-fold-note' }, fmt(t('foldedNote'), { count })) : null),
          collapsed ? null : h('div', { className: 'dsh-rules-fold-body', id: bodyId }, renderFolds(entry.children, key)))
        })
      }

      function syncScroll() {
        const area = areaRef.current
        if (!area) return
        const top = typeof area.scrollTop === 'number' ? area.scrollTop : 0
        scrollRef.current = top
        const gutter = gutterRef.current
        if (gutter && gutter.style) gutter.style.transform = 'translateY(' + (-top) + 'px)'
      }

      function measureRows() {
        const area = areaRef.current
        const mirror = mirrorRef.current
        if (!area || !mirror) return
        if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return
        try {
          const style = window.getComputedStyle(area)
          const paddingLeft = parseFloat(style.paddingLeft) || 0
          const paddingRight = parseFloat(style.paddingRight) || 0
          const computed = parseFloat(style.lineHeight)
          const lineHeight = computed > 0 ? computed : 22
          const width = Math.max(40, (area.clientWidth || 0) - paddingLeft - paddingRight)
          if (mirror.style) mirror.style.width = width + 'px'
          const children = mirror.children
          const next = []
          let changed = false
          for (let index = 0; index < children.length; index += 1) {
            const node = children[index]
            const height = node.offsetHeight || lineHeight
            const count = Math.max(1, Math.round(height / lineHeight))
            next.push(count)
            if (rows[index] !== count) changed = true
          }
          if (next.length !== rows.length) changed = true
          if (changed) setRows(next)
        } catch (error) {
          // 测量失败时行号按 1 行显示，不影响编辑
        }
      }

      function toggleGroup(scope) {
        const next = { global: collapsed.global === true, project: collapsed.project === true }
        next[scope] = !next[scope]
        setCollapsed(next)
        writePrefs({ collapsed: next })
      }

      function chooseMode(next) {
        if (next === 'edit' && activeFile !== null && activeFile.readOnly === true) return
        if (next === mode) return
        setMode(next)
        writePrefs({ mode: next })
      }

      function onEditorKeyDown(event) {
        const meta = event.ctrlKey || event.metaKey
        if (meta && !event.altKey && !event.shiftKey) {
          const key = typeof event.key === 'string' ? event.key.toLowerCase() : ''
          if (key === 's') {
            event.preventDefault()
            if (activeDirty && busy === null) void save(activeScope)
            return
          }
          if (key === 'e') {
            event.preventDefault()
            chooseMode(effectiveMode === 'edit' ? 'read' : 'edit')
            return
          }
        }
        if (event.key === 'Backspace' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
          if (activeFile === null || busy !== null) return
          const area = areaRef.current
          if (!area || typeof area.selectionStart !== 'number' || typeof area.selectionEnd !== 'number') return
          if (area.selectionStart !== area.selectionEnd) return
          const value = activeContent
          const pos = Math.max(0, Math.min(area.selectionStart, value.length))
          const lineStart = lineStartAt(value, pos)
          const lineEnd = lineEndAt(value, pos)
          const line = value.slice(lineStart, lineEnd)
          const prevLine = lineStart > 0 ? value.slice(lineStartAt(value, lineStart - 1), lineStart - 1) : ''
          const prevIndent = /^[ \t\u3000]*/.exec(prevLine)[0].length
          if (line.trim() === '') {
            // blank line: remove it and put the caret on the next line (or the previous line's end at EOF)
            event.preventDefault()
            if (lineEnd < value.length) {
              commitEditorValue(value.slice(0, lineStart) + value.slice(lineEnd + 1), lineStart, lineStart)
            } else if (lineStart > 0) {
              const nextValue = value.slice(0, lineStart - 1)
              commitEditorValue(nextValue, nextValue.length, nextValue.length)
            }
            return
          }
          const targetOffset = Math.min(prevIndent, line.length)
          if (pos === lineEnd && targetOffset < line.length) {
            // end of a text line: retreat to the previous line's indentation column
            event.preventDefault()
            moveCaretTo(lineStart + targetOffset)
            return
          }
          if (pos === lineStart + targetOffset) {
            // already at that indentation column: move to the leftmost edge of the next line
            event.preventDefault()
            if (lineEnd < value.length) moveCaretTo(lineEnd + 1)
            return
          }
          return
        }
        if (event.key === 'Enter' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
          if (activeFile === null || busy !== null) return
          const area = areaRef.current
          if (!area || typeof area.selectionStart !== 'number' || typeof area.selectionEnd !== 'number') return
          if (area.selectionStart !== area.selectionEnd) return
          const value = activeContent
          const pos = Math.max(0, Math.min(area.selectionStart, value.length))
          const lineStart = lineStartAt(value, pos)
          const lineEnd = lineEndAt(value, pos)
          if (pos !== lineEnd) return
          const line = value.slice(lineStart, lineEnd)
          const list = parseListLine(line)
          if (list !== null) {
            event.preventDefault()
            if (list.content.trim() === '') {
              // empty list item: clear the marker that was just added and put the caret at the very front
              const nextValue = value.slice(0, lineStart) + value.slice(lineEnd)
              commitEditorValue(nextValue, lineStart, lineStart)
              return
            }
            const nextMarker = list.kind === 'ordered'
              ? (list.number + 1) + list.delimiter + ' '
              : list.char + ' '
            const inserted = '\n' + list.indent + nextMarker
            const nextValue = value.slice(0, pos) + inserted + value.slice(pos)
            const caretPos = pos + inserted.length
            commitEditorValue(nextValue, caretPos, caretPos)
            return
          }
          if (line.trim() === '') {
            event.preventDefault()
            if (line.length === 0) {
              // truly empty line: an ordinary newline
              const nextValue = value.slice(0, pos) + '\n' + value.slice(pos)
              commitEditorValue(nextValue, pos + 1, pos + 1)
              return
            }
            // whitespace-only line (the indent just inherited from a text line): clear it, caret to the very front
            const nextValue = value.slice(0, lineStart) + value.slice(lineEnd)
            commitEditorValue(nextValue, lineStart, lineStart)
            return
          }
          // non-list text line: newline keeping the same indentation, caret after it
          event.preventDefault()
          const indent = /^[ \t\u3000]*/.exec(line)[0]
          const inserted = '\n' + indent
          const nextValue = value.slice(0, pos) + inserted + value.slice(pos)
          const caretPos = pos + inserted.length
          commitEditorValue(nextValue, caretPos, caretPos)
          return
        }
        if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return
        if (activeFile === null || busy !== null) return
        const area = areaRef.current
        if (!area || typeof area.selectionStart !== 'number' || typeof area.selectionEnd !== 'number') return
        event.preventDefault()
        const start = area.selectionStart
        const end = area.selectionEnd
        const inserted = '  '
        const nextValue = activeContent.slice(0, start) + inserted + activeContent.slice(end)
        editDraft(activeScope, activeFile, nextValue)
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => {
            try {
              area.selectionStart = start + inserted.length
              area.selectionEnd = start + inserted.length
            } catch (error) {
              // 光标复位是可选优化
            }
          })
        }
      }

      function askDelete(scope, file) {
        if (busy !== null || file.readOnly === true) return
        setPendingDelete({ scope, path: file.path, name: file.name, revision: file.revision })
      }

      async function confirmDelete() {
        const target = pendingDelete
        if (target === null || busy !== null) return
        const key = 'delete:' + target.scope
        setBusy(key)
        setActionError(null)
        setNotice(null)
        try {
          const result = await rpc('delete', { sessionId, scope: target.scope, path: target.path, revision: target.revision })
          if (!mounted.current) return
          setPendingDelete(null)
          if (result && result.catalog) {
            setCatalog(result.catalog)
            reconcileSelection(result.catalog, null)
          }
          setDrafts((previous) => {
            const draftId = draftKey(target.scope, target.path)
            if (!(draftId in previous)) return previous
            const next = { ...previous }
            delete next[draftId]
            return next
          })
          const backup = result && typeof result.backup === 'string' ? basenameOf(result.backup) : ''
          setNotice({ text: fmt(t('deletedToast'), { path: target.path, backup }) })
        } catch (error) {
          if (mounted.current) setActionError(error)
        } finally {
          if (mounted.current) setBusy((current) => (current === key ? null : current))
        }
      }

      useEffect(() => {
        setCaret({ line: 1, column: 1 })
      }, [activeKey])

      // After a toolbar/shortcut edit, restore the caret to the position the operation asked for.
      useEffect(() => {
        const pending = pendingCaret.current
        if (pending === null) return
        pendingCaret.current = null
        const area = areaRef.current
        if (!area) return
        try {
          if (typeof area.focus === 'function') area.focus()
          if (typeof area.setSelectionRange === 'function') area.setSelectionRange(pending.start, pending.end)
          else {
            area.selectionStart = pending.start
            area.selectionEnd = pending.end
          }
        } catch (error) {
          /* a textarea selection only exists in a browser */
        }
      }, [activeContent])

      useEffect(() => {
        measureRows()
      }, [activeContent, effectiveMode, rows, activeKey])

      useEffect(() => {
        syncScroll()
      })

      useEffect(() => {
        if (pendingDelete === null) return
        const node = deleteButtonRef.current
        if (node && typeof node.focus === 'function') node.focus()
      }, [pendingDelete])

      useEffect(() => {
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
        const onResize = () => measureRows()
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
      }, [activeContent, effectiveMode])
      function renderEmptyWorkspace() {
        const projectCreatable = catalog.project.creatable.length > 0
        const globalCreatable = catalog.global.creatable.length > 0
        const primary = projectCreatable ? 'project' : 'global'
        return h('div', { className: 'dsh-rules-blank-wrap' },
          h('div', { className: 'dsh-rules-blank' },
            h('span', { className: 'dsh-rules-empty-art', 'data-scope': primary }, h(Icon, { name: primary === 'project' ? 'folder' : 'globe', size: 21 })),
            h('h3', { className: 'dsh-rules-blank-title' }, t(primary === 'project' ? 'emptyProjectTitle' : 'emptyGlobalTitle')),
            h('p', null, t(primary === 'project' ? 'emptyProjectBody' : 'emptyGlobalBody')),
            h('div', { className: 'dsh-rules-blank-actions' },
              h('button', {
                type: 'button',
                className: 'dsh-rules-btn dsh-rules-btn--primary',
                disabled: busy !== null || (primary === 'project' ? !projectCreatable : !globalCreatable),
                onClick: () => startCreate(primary),
              }, h(Icon, { name: 'plus', size: 13 }), t(primary === 'project' ? 'newProject' : 'newGlobal')),
              primary === 'project' && globalCreatable
                ? h('button', { type: 'button', className: 'dsh-rules-btn dsh-rules-btn--quiet', disabled: busy !== null, onClick: () => startCreate('global') }, h(Icon, { name: 'plus', size: 13 }), t('newGlobal'))
                : null)))
      }

      function renderState() {
        if (loadError !== null) {
          return h('div', { className: 'dsh-rules-statewrap' },
            h('div', { className: 'dsh-rules-statecard', 'data-kind': 'error', role: 'alert' },
              h('span', { className: 'dsh-rules-empty-art' }, h(Icon, { name: 'alert', size: 20 })),
              h('strong', null, t('loadFailedTitle')),
              h('p', null, prettyError(t, loadError)),
              h('button', { type: 'button', className: 'dsh-rules-btn dsh-rules-btn--primary', disabled: busy !== null, onClick: () => { void load(true) } }, busy === 'load' ? t('loadingShort') : t('retry'))))
        }
        return h('div', { className: 'dsh-rules-statewrap' },
          h('div', { className: 'dsh-rules-statecard', 'data-kind': 'loading', role: 'status' },
            h('span', { className: 'dsh-rules-spinner', 'aria-hidden': true }),
            h('strong', null, t('loadingFull'))))
      }

      const alertError = actionError ?? (catalog !== null ? loadError : null)
      /* ---- v1.4: version update against the GitHub repository ---- */
      async function checkUpdate() {
        setUpdateState('checking')
        setUpdateView({ state: 'checking', error: null, info: null })
        try {
          const info = await rpc('update-check', {})
          setUpdateState(info && info.hasUpdate ? 'available' : 'latest')
          if (info && typeof info.current === 'string') setLocalVersion(info.current)
          setUpdateView({ state: 'ready', error: null, info })
        } catch (error) {
          setUpdateState('error')
          setUpdateView({ state: 'error', error, info: null })
        }
      }

      async function installUpdateNow(version) {
        setUpdateView({ state: 'installing', info: updateView?.info ?? null, error: null, target: version })
        try {
          const result = await rpc('update-install', { version })
          setUpdateView({ state: 'installed', info: updateView?.info ?? null, error: null, result })
        } catch (error) {
          setUpdateView({ state: 'error', info: updateView?.info ?? null, error })
        }
      }

      function renderUpdateDialog() {
        const view = updateView
        if (view === null) return null
        const info = view.info
        const checking = view.state === 'checking'
        const installing = view.state === 'installing'
        const installed = view.state === 'installed'
        const busyUpdate = checking || installing
        return h('div', {
          className: 'dsh-rules-scrim',
          'data-dsh-rules-update': '',
          onClick: (event) => { if (event.target === event.currentTarget && !busyUpdate) setUpdateView(null) },
        },
        h('div', { className: 'dsh-rules-dialog dsh-rules-update', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('updateTitle') },
          h('div', { className: 'dsh-rules-dialog-head' },
            h('span', { className: 'dsh-rules-dialog-icon dsh-rules-update-icon' }, h(Icon, { name: 'refresh', size: 16 })),
            h('div', null,
              h('h3', { className: 'dsh-rules-dialog-title' }, t('updateTitle')),
              info !== null && view.state === 'ready'
                ? h('p', { className: 'dsh-rules-update-sum' }, fmt(t('updateCurrent'), { version: info.current }) + ' → ' + fmt(t('updateLatest'), { version: info.latest }))
                : null)),
          checking ? h('p', { className: 'dsh-rules-update-body' }, t('updateChecking')) : null,
          info !== null && (view.state === 'ready' || installing || installed) && info.notes.length > 0
            ? h('div', { className: 'dsh-rules-update-notes' },
              h('strong', null, t('updateNotes')),
              h('ul', null, info.notes.map((line, index) => h('li', { key: 'n' + index }, line))))
            : null,
          view.state === 'error'
            ? h('p', { className: 'dsh-rules-update-body dsh-rules-update-error', role: 'alert' }, prettyError(t, view.error))
            : null,
          installed
            ? h('p', { className: 'dsh-rules-update-body dsh-rules-update-ok', role: 'status' }, t('updateRestart'))
            : null,
          view.state === 'ready' && info !== null && !info.hasUpdate
            ? h('p', { className: 'dsh-rules-update-body' }, t('updateNone'))
            : null,
          h('p', { className: 'dsh-rules-update-foot' }, t('updateDesktopNote')),
          h('div', { className: 'dsh-rules-dialog-actions' },
            h('button', { type: 'button', className: 'dsh-rules-btn dsh-rules-btn--quiet', disabled: busyUpdate, onClick: () => setUpdateView(null) }, t('updateClose')),
            info !== null && view.state === 'ready' && info.hasUpdate
              ? h('button', { type: 'button', className: 'dsh-rules-btn dsh-rules-btn--primary', 'data-update-install': info.latest, onClick: () => { void installUpdateNow(info.latest) } }, fmt(t('updateInstall'), { version: info.latest }))
              : installing
                ? h('span', { className: 'dsh-rules-update-body' }, t('updateInstalling'))
                : null)))
      }
      let workspaceContent = null
      if (catalog === null) {
        workspaceContent = renderState()
      } else if (creating !== null) {
        workspaceContent = renderCreateView()
      } else if (activeEntry !== null) {
        workspaceContent = renderDoc()
      } else {
        workspaceContent = renderEmptyWorkspace()
      }

      return h('div', {
        className: 'dsh-rules-root',
        'data-dsh-rules-panel': '',
        'data-dsh-rules-view': '',
        'data-conversation-composer-overlay': '',
        'aria-label': t('panelLabel'),
      },
      h('style', null, CSS),
      h('div', { className: 'dsh-rules-frame' },
        h('header', { className: 'dsh-rules-topbar' },
          h('div', { className: 'dsh-rules-brand' },
            h('span', { className: 'dsh-rules-brand-icon' }, h(Icon, { name: 'rules', size: 18 })),
            h('div', { className: 'dsh-rules-heading-group' },
              h('h2', { className: 'dsh-rules-title' }, t('title'),
                localVersion !== null ? h('span', { className: 'dsh-rules-version', title: fmt(t('versionHint'), { version: localVersion }) }, 'v' + localVersion) : null),
              h('p', { className: 'dsh-rules-subtitle' }, t('subtitle')))),
          h('div', { className: 'dsh-rules-topactions' },
            dirtyCount > 0 ? h('span', { className: 'dsh-rules-unsaved-badge', role: 'status' }, fmt(t('unsavedCount'), { count: dirtyCount })) : null,
            h('button', {
              type: 'button',
              className: 'dsh-rules-btn dsh-rules-btn--ghost' + (updateState === 'available' ? ' dsh-rules-btn--update' : ''),
              'data-action': 'update-check',
              'data-update-state': updateState,
              disabled: busy !== null,
              onClick: () => { void checkUpdate() },
            },
              h(Icon, { name: 'refresh', size: 14 }),
              updateState === 'latest' ? t('updateNone')
                : updateState === 'available' ? t('updateAvailableShort')
                  : updateState === 'checking' ? t('updateChecking') : t('updateCheck')),
            h('button', { type: 'button', className: 'dsh-rules-btn dsh-rules-btn--ghost', disabled: busy !== null, onClick: requestReload }, h(Icon, { name: 'refresh', size: 14 }), busy === 'load' ? t('loadingShort') : t('refresh')))),
        notice !== null ? banner('ok', notice.text, () => setNotice(null)) : null,
        alertError !== null ? banner('error', prettyError(t, alertError), () => { setActionError(null); setLoadError(null) }) : null,
        catalog === null
          ? workspaceContent
          : h('main', { className: 'dsh-rules-main' }, renderSidebar(), h('div', { className: 'dsh-rules-workspace' }, workspaceContent)),
        pendingDelete !== null && catalog !== null ? renderDeleteDialog() : null,
        tableDialog !== null ? renderTableDialog() : null,
        renderUpdateDialog()))
    }

    return {
      inject: ['slots', 'locale', 'connection'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-rules-panel: dictionaries')
        // The slot label is resolved outside the component, so bind a translator
        // in this scope too instead of relying on the component's injected t.
        const t = ctx.locale.bind(NS)
        const rpc = async (method, payload, signal) => {
          const connection = ctx.get('connection') ?? ctx.connection
          if (!connection || typeof connection.rpc?.call !== 'function') {
            const unavailable = new Error('Connection RPC is unavailable')
            unavailable.code = 'rules-panel/transport'
            throw unavailable
          }
          let result
          try {
            result = await connection.rpc.call(CHANNEL, method, payload, signal)
          } catch (cause) {
            if (signal?.aborted) throw cause
            const transport = new Error(cause instanceof Error ? cause.message : String(cause))
            transport.code = 'rules-panel/transport'
            throw transport
          }
          if (!result || typeof result !== 'object') {
            const invalid = new Error('Invalid rules RPC result')
            invalid.code = 'rules-panel/transport'
            throw invalid
          }
          if (!result.ok) {
            const failure = new Error(result.error && typeof result.error.message === 'string' ? result.error.message : 'Rules operation failed')
            failure.code = result.error && typeof result.error.code === 'string' ? result.error.code : 'rules-panel/unknown'
            throw failure
          }
          return result.value
        }
        ctx.slots.inject('conversation.view', () => ctx.slots.register({
          name: 'conversation.view',
          id: 'dsh-rules-panel',
          // Alongside Chat (0), Trajectory (10) and Context (20).
          order: 25,
          locale: NS,
          label: () => t('viewRules'),
          inject: () => ({ rpc }),
        }, RulesPanel))
      },
    }
  },
})
