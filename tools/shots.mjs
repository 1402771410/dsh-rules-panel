import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import vm from 'node:vm'

const tick = () => new Promise(resolve => setImmediate(resolve))
const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')

function loadPlugin(react) {
  let registration
  const dictionaries = new Map()
  const sandbox = {
    window: {
      __ModuleLoader__: { load(value) { registration = value } },
      addEventListener() {},
      removeEventListener() {},
      confirm: () => true,
    },
    console,
    setTimeout,
    clearTimeout,
    AbortController,
  }
  vm.runInNewContext(source, sandbox, { filename: 'client.js' })
  assert.equal(registration.id, '@local/dsh-rules-panel')
  const plugin = registration.factory(name => {
    assert.equal(name, 'react')
    return react
  })
  const ctx = {
    effect(setup) {
      const cleanup = setup()
      return cleanup
    },
    locale: {
      register(ns, dicts) {
        for (const [locale, dict] of Object.entries(dicts)) dictionaries.set(`${ns}:${locale}`, dict)
        return () => { for (const locale of Object.keys(dicts)) dictionaries.delete(`${ns}:${locale}`) }
      },
      // Same contract as the real bound translator: registered dictionaries only.
      bind(ns) {
        return (key) => {
          const dict = dictionaries.get(`${ns}:zh`) ?? {}
          return dict[key] ?? key
        }
      },
    },
    slots: {
      inject(name, callback) {
        assert.equal(name, 'conversation.view')
        return callback()
      },
      register(options, Component) {
        registration.entry = { name: options.name, id: options.id, order: options.order, options, Component }
        return () => {}
      },
    },
    get() { return undefined },
  }
  plugin.apply(ctx)
  return { plugin, ctx, dictionaries, entry: registration.entry }
}

/** A small hook runtime for the pure RulesPanel function. */
function createHarness() {
  let cursor = 0
  const states = []
  const refs = []
  let mountedEffects = new Map()
  const React = {
    Fragment: Symbol.for('fragment'),
    createElement(type, props, ...children) {
      return { type, props: props ?? {}, children: children.flat(Infinity).filter(child => child !== null && child !== false && child !== undefined) }
    },
    useState(initial) {
      const i = cursor++
      if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial
      return [states[i], (next) => { states[i] = typeof next === 'function' ? next(states[i]) : next }]
    },
    useRef(initial) {
      const i = cursor++
      if (!(i in refs)) refs[i] = { current: initial }
      return refs[i]
    },
    useEffect(fn, deps) {
      pendingEffects.push({ index: cursor++, fn, deps })
    },
  }
  let pendingEffects = []
  let tree
  function call(Component, props) {
    cursor = 0
    pendingEffects = []
    tree = Component(props)
    const next = new Map()
    for (const effect of pendingEffects) {
      const previous = mountedEffects.get(effect.index)
      const same = previous && previous.deps && effect.deps && previous.deps.length === effect.deps.length
        && effect.deps.every((value, i) => Object.is(value, previous.deps[i]))
      if (same) {
        next.set(effect.index, previous)
        continue
      }
      if (typeof previous?.cleanup === 'function') previous.cleanup()
      next.set(effect.index, { deps: effect.deps, cleanup: effect.fn() })
    }
    for (const [index, previous] of mountedEffects) {
      if (!next.has(index) && typeof previous.cleanup === 'function') previous.cleanup()
    }
    mountedEffects = next
    return tree
  }
  function walk(visit, node = tree) {
    if (node == null || typeof node !== 'object') return
    visit(node)
    if (Array.isArray(node.children)) for (const child of node.children) walk(visit, child)
  }
  return {
    React,
    call,
    states,
    find: predicate => {
      const found = []
      walk(node => { if (predicate(node)) found.push(node) })
      return found
    },
    click(node, event = {}) {
      return node.props.onClick?.({ stopPropagation() {}, preventDefault() {}, ...event })
    },
    text() {
      const flatten = value => typeof value === 'string' ? value
        : value == null || typeof value === 'boolean' ? ''
          : Array.isArray(value) ? value.map(flatten).join(' ')
            : flatten(value.children ?? [])
      return flatten(tree)
    },
  }
}
function connectPanel(harness, loaded, rpc) {
  const Component = loaded.entry.Component
  const t = key => {
    const value = loaded.dictionaries.get('dshRulesPanel:zh')?.[key]
    if (value === undefined) throw new Error('missing zh copy: ' + key)
    return value
  }
  return { Component, props: { sessionId: 'shot', rpc, t } }
}
/* ------------------------------------------------------------------ *
 * Screenshot renderer: mounts the real RulesPanel bundle in a hook
 * runtime, then serializes the returned vnode tree to HTML with the
 * plugin's own CSS and the app's real theme token values. No mocks of
 * the component itself: every pixel comes from client.js output.
 * ------------------------------------------------------------------ */
import { writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BT = String.fromCharCode(96)
const pluginDir = dirname(dirname(fileURLToPath(import.meta.url)))
const outDir = join(pluginDir, 'docs', 'shots')
const srcDir = join(outDir, '.src')
mkdirSync(srcDir, { recursive: true })

const panelSource = await readFile(new URL('../client.js', import.meta.url), 'utf8')
// The stylesheet sits on its own line after "const CSS = `" and ends with a backtick
// on a line of its own. Do not search for the next backtick: the CSS itself does not
// contain one today, but a match on the same line (opening tick) would yield an empty
// slice and silently drop every style rule from the rendered pages.
const cssOpen = panelSource.indexOf('const CSS = ' + BT + '\n')
const cssClose = cssOpen < 0 ? -1 : panelSource.indexOf('\n' + BT, cssOpen)
if (cssOpen < 0 || cssClose < 0) throw new Error('cannot locate the plugin stylesheet')
const pluginCss = panelSource.slice(cssOpen + ('const CSS = ' + BT + '\n').length, cssClose)
if (pluginCss.length < 5000) throw new Error('plugin stylesheet extraction looks wrong: ' + pluginCss.length + ' chars')

const TOKENS = [
  ':root {',
  '  --dsw-alias-bg-base: rgb(255, 255, 255);',
  '  --dsw-alias-bg-layer-1: rgb(255, 255, 255);',
  '  --dsw-alias-bg-layer-2: rgb(255, 255, 255);',
  '  --dsw-alias-border-l1: rgba(0, 0, 0, 0.04);',
  '  --dsw-alias-border-l2: rgba(0, 0, 0, 0.1);',
  '  --dsw-alias-brand-primary: rgb(15, 17, 21);',
  '  --dsw-alias-label-primary: rgb(15, 17, 21);',
  '  --dsw-alias-label-secondary: rgb(97, 102, 107);',
  '  --dsw-alias-state-error-primary: rgb(236, 19, 19);',
  '  --dsw-alias-state-success-primary: rgb(34, 197, 94);',
  '  --dsw-alias-state-warn-primary: rgb(245, 158, 11);',
  '  --dsw-static-neutral-bluish-00: rgb(255, 255, 255);',
  '  --dsw-static-neutral-bluish-100: rgb(235, 238, 242);',
  '  --dsw-static-neutral-bluish-200: rgb(225, 229, 238);',
  '  --dsw-static-neutral-bluish-700: rgb(97, 102, 107);',
  '  --dsw-static-neutral-bluish-900: rgb(27, 27, 28);',
  '  --dsw-static-neutral-bluish-1000: rgb(15, 17, 21);',
  '  --dsw-static-red-600: rgb(236, 19, 19);',
  '  --dsw-static-green-500: rgb(34, 197, 94);',
  '  --dsw-static-amber-500: rgb(245, 158, 11);',
  '}',
].join('\n')

const PAGE_CSS = [
  'html, body { margin: 0; padding: 0; background: rgb(255, 255, 255); }',
  'body { font-family: "Segoe UI", "Microsoft YaHei", system-ui, sans-serif; color: rgb(15, 17, 21); }',
  '.shot { padding: 22px; }',
  '.frame { display: flex; overflow: hidden; border: 1px solid rgba(0, 0, 0, 0.1); border-radius: 14px; background: rgb(255, 255, 255); }',
  '.frame > .dsh-rules-root { height: 100%; padding-bottom: 12px; }',
  '.frame .dsh-rules-root { flex: 1; }',
  '.bar-only { padding: 20px; }',
  '.bar-only .dsh-rules-root { height: auto; padding-bottom: 0; }',
].join('\n')

function page(title, inner, width) {
  return ['<!doctype html>', '<html lang="zh-CN"><head><meta charset="utf-8">', '<title>' + title + '</title>',
    '<style>' + TOKENS + '\n' + PAGE_CSS + '\n' + pluginCss + '</style>',
    '<style>body { width: ' + width + 'px; }</style>',
    '</head><body>' + inner + '</body></html>'].join('\n')
}

function esc(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'path', 'circle', 'rect', 'line', 'polyline'])
const SKIP = new Set(['children', 'key', 'ref'])
function attrText(props, tag) {
  const parts = []
  for (const [name, value] of Object.entries(props)) {
    if (SKIP.has(name) || value === null || value === undefined || value === false) continue
    if (/^on[A-Z]/.test(name)) continue
    if (name === 'className') { parts.push('class="' + esc(value) + '"'); continue }
    if (name === 'style') {
      const decl = Object.entries(value).map(([k, v]) => k.replace(/[A-Z]/g, m => '-' + m.toLowerCase()) + ':' + v).join(';')
      parts.push('style="' + esc(decl) + '"')
      continue
    }
    if (name === 'value') { if (tag === 'textarea' || tag === 'input') continue; parts.push('data-value="' + esc(value) + '"'); continue }
    if (value === true) { parts.push(name); continue }
    parts.push(name + '="' + esc(value) + '"')
  }
  return parts.join(' ')
}
function toHtml(node) {
  if (node === null || node === undefined || node === false || node === true) return ''
  if (typeof node === 'string') return esc(node)
  if (typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(toHtml).join('')
  const tag = node.type
  if (typeof tag !== 'string') return node.children.map(toHtml).join('')
  const attrs = attrText(node.props || {}, tag)
  if (tag === 'textarea') return '<textarea ' + attrs + '>' + esc(node.props.value === undefined ? '' : node.props.value) + '</textarea>'
  if (tag === 'input') {
    const value = node.props.value === undefined ? '' : ' value="' + esc(node.props.value) + '"'
    return '<input ' + attrs + value + '>'
  }
  if (VOID.has(tag)) return '<' + tag + (attrs ? ' ' + attrs : '') + '>'
  return '<' + tag + (attrs ? ' ' + attrs : '') + '>' + node.children.map(toHtml).join('') + '</' + tag + '>'
}

/* Eagerly expand the stateless helper components (Icon) so the tree is plain host elements. */
function shimReact(harness) {
  const base = harness.React
  const create = base.createElement
  base.createElement = function (type, props, ...children) {
    if (typeof type === 'function') return type({ ...(props || {}), children: children.flat(Infinity) })
    return create(type, props, ...children)
  }
  return base
}

const GLOBAL_DOC = [
  '# 全局规则', '', '作用于所有会话，项目内可再补充。', '',
  '## 沟通', '', '- 结论先行：先给结果，再给过程。', '- 不确定就说不确定，不要编造。', '- 回复用简体中文，代码、命令、报错保留原文。', '',
  '## 工具', '', '- 改文件前先读文件。', '- 大范围改动整块替换，不要逐行打补丁。', '- 命令失败先看退出码和 stderr，再决定是否重试。', '',
  '### 提交', '', '- 不主动 commit，等明确指令。', '- 提交信息写清动机，不写 「update」。', ''
].join('\n')

const PROJECT_DOC = [
  '# 项目规则', '', '本仓库在全局规则之上追加以下约定。', '',
  '## 目录结构', '', '- apps/web：桌面端外壳与页面', '- packages/core：运行时与插件宿主', '- plugins/：本地插件源码', '',
  '## 命令', '', BT + BT + BT + 'bash', 'pnpm install', 'pnpm test', 'pnpm build', BT + BT + BT, '',
  '## 待办', '', '- [x] 迁移到 v1.3 符号快捷键', '- [ ] 补 README 实测截图', '- [ ] 发一个公开仓库', '',
  '| 项 | 值 |', '| --- | --- |', '| 包管理 | pnpm |', '| 测试 | node --test |', '| 行宽 | 120 |', ''
].join('\n')

function catalog(overrides = {}) {
  const file = (scope, name, label, content) => ({ scope, path: 'C:\\work\\alpha\\' + name, label, name, content, revision: 'a'.repeat(64), size: content.length, mtimeMs: Date.now(), readOnly: false, eol: '\n' })
  return {
    session: { cwd: 'C:\\work\\alpha', projectRoot: 'C:\\work\\alpha', projectRootMarked: true },
    budget: { maxBytes: 65536, maxSourceBytes: 1048576, names: { base: ['AGENTS.md', 'CLAUDE.md'], local: ['AGENTS.local.md', 'CLAUDE.local.md'] } },
    global: {
      files: [file('global', 'AGENTS.md', '~/.dsh/AGENTS.md', GLOBAL_DOC)],
      creatable: [{ path: 'C:\\home\\.agents\\AGENTS.md', label: '~/.agents/AGENTS.md', name: 'AGENTS.md' }],
    },
    project: {
      files: overrides.emptyProject ? [] : [
        file('project', 'AGENTS.md', 'AGENTS.md', PROJECT_DOC),
        file('project', 'AGENTS.local.md', 'AGENTS.local.md', '# 本机补充\n\n- 本机 Node 用 22.x。\n'),
      ],
      creatable: [
        { path: 'C:\\work\\alpha\\AGENTS.md', label: 'AGENTS.md', name: 'AGENTS.md' },
        { path: 'C:\\work\\alpha\\CLAUDE.md', label: 'CLAUDE.md', name: 'CLAUDE.md' },
        { path: 'C:\\work\\alpha\\AGENTS.local.md', label: 'AGENTS.local.md', name: 'AGENTS.local.md' },
        { path: 'C:\\work\\alpha\\CLAUDE.local.md', label: 'CLAUDE.local.md', name: 'CLAUDE.local.md' },
      ],
    },
  }
}

async function mount(overrides) {
  const harness = createHarness()
  const react = shimReact(harness)
  const loaded = loadPlugin(react)
  const panel = connectPanel(harness, loaded, async method => method === 'list' ? catalog(overrides) : null)
  harness.call(panel.Component, panel.props)
  await tick()
  harness.call(panel.Component, panel.props)
  return { harness, panel }
}

function writeShot(name, html) {
  const file = join(srcDir, name + '.html')
  writeFileSync(file, html)
  return file
}

const shots = []

/* 01 — edit mode on a real project file */
const edit = await mount()
edit.harness.click(edit.harness.find(n => n.props.className === 'dsh-rules-file')[1])
edit.harness.call(edit.panel.Component, edit.panel.props)
shots.push(writeShot('01-panel-edit', page('edit', '<div class="shot"><div class="frame" style="height:720px">' + toHtml(edit.harness.call(edit.panel.Component, edit.panel.props)) + '</div></div>', 1200)))

/* 02 — the symbol bar on its own */
const bar = edit.harness.find(n => n.props.className === 'dsh-rules-quickbar')[0]
if (!bar) throw new Error('no quickbar in edit mode')
shots.push(writeShot('02-symbol-bar', page('bar', '<div class="shot"><div class="frame bar-only">' + toHtml({ type: 'div', props: { className: 'dsh-rules-root' }, children: [bar] }) + '</div></div>', 1000)))

/* 03 — read mode with a collapsed section */
const read = await mount()
read.harness.click(read.harness.find(n => n.props.className === 'dsh-rules-file')[1])
read.harness.call(read.panel.Component, read.panel.props)
read.harness.click(read.harness.find(n => n.props.className === 'dsh-rules-modetab')[1])
read.harness.call(read.panel.Component, read.panel.props)
read.harness.click(read.harness.find(n => n.props.className === 'dsh-rules-fold-toggle')[1])
read.harness.call(read.panel.Component, read.panel.props)
shots.push(writeShot('03-read-fold', page('read', '<div class="shot"><div class="frame" style="height:720px">' + toHtml(read.harness.call(read.panel.Component, read.panel.props)) + '</div></div>', 1200)))

/* 04 — empty project, the four standard candidates */
const empty = await mount({ emptyProject: true })
const textOf = node => typeof node === 'string' ? node : node && typeof node === 'object' ? (node.children || []).map(textOf).join('') : ''
const trigger = empty.harness.find(n => typeof n.props.onClick === 'function' && textOf(n).includes('新建项目规则'))[0]
if (!trigger) throw new Error('no create trigger in empty state')
empty.harness.click(trigger)
shots.push(writeShot('04-create', page('create', '<div class="shot"><div class="frame" style="height:560px">' + toHtml(empty.harness.call(empty.panel.Component, empty.panel.props)) + '</div></div>', 1200)))

console.log(shots.join('\n'))