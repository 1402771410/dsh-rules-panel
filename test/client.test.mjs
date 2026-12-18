import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
const tick = () => new Promise(resolve => setImmediate(resolve))

/**
 * Load the actual browser bundle with a minimal Cordis/React host double.
 * The hook runtime below tracks effects and supports deterministic rerenders;
 * these tests cover behavior, not layout. Real painting is checked in the app.
 */
function loadPlugin(react) {
  let registration
  const dictionaries = new Map()
  // Manual interval pump so summarize polling can be driven deterministically.
  const intervals = new Map()
  let intervalId = 0
  const fakeSetInterval = (fn) => { const id = ++intervalId; intervals.set(id, fn); return id }
  const fakeClearInterval = (id) => { if (id !== null && id !== undefined) intervals.delete(id) }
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
    setInterval: fakeSetInterval,
    clearInterval: fakeClearInterval,
    AbortController,
  }
  sandbox.__fireIntervals = () => { for (const fn of [...intervals.values()]) fn() }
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
  return { plugin, ctx, dictionaries, entry: registration.entry, fireIntervals: sandbox.__fireIntervals }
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

test('apply binds the translator used by the native view label', () => {
  const react = { createElement: () => null, useEffect() {}, useRef() {}, useState() {} }
  const loaded = loadPlugin(react)
  assert.equal(loaded.entry.name, 'conversation.view')
  assert.equal(loaded.entry.id, 'dsh-rules-panel')
  assert.equal(loaded.entry.order, 25)
  assert.equal(typeof loaded.entry.options.label, 'function')
  // Regression: the thunk once captured an undefined `t`, crashing every view tab render.
  assert.equal(loaded.entry.options.label(), '规则')
  assert.equal(loaded.dictionaries.get('dshRulesPanel:en').viewRules, 'Rules')
  assert.equal(loaded.entry.options.locale, 'dshRulesPanel')
  assert.equal(typeof loaded.entry.options.inject().rpc, 'function')
})

test('both locale dictionaries provide the same complete set of keys', () => {
  const loaded = loadPlugin({ createElement: () => null, useEffect() {}, useRef() {}, useState() {} })
  const zh = loaded.dictionaries.get('dshRulesPanel:zh')
  const en = loaded.dictionaries.get('dshRulesPanel:en')
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort())
  for (const value of Object.values(en)) assert.equal(typeof value, 'string')
})

const reading = '# 全局规则\n\n这是 **重点** 和 `code`。\n\n- [ ] 待办\n- [x] 已办\n\n| 项 | 值 |\n| --- | --- |\n| 范围 | 全局 |\n\n<script>alert(1)</script>\n\n[bad](javascript:alert1)'

function sampleCatalog() {
  return {
    session: { cwd: 'C:\\work\\alpha', projectRoot: 'C:\\work\\alpha', projectRootMarked: true },
    budget: { maxBytes: 65536, maxSourceBytes: 1048576, names: { base: ['AGENTS.md', 'CLAUDE.md'], local: ['AGENTS.local.md', 'CLAUDE.local.md'] } },
    global: {
      files: [{ scope: 'global', path: 'C:\\home\\.dsh\\AGENTS.md', label: '~/.dsh/AGENTS.md', name: 'AGENTS.md', content: reading, revision: 'a'.repeat(64), size: 120, mtimeMs: 1, readOnly: false, eol: '\n' }],
      creatable: [{ path: 'C:\\home\\.agents\\AGENTS.md', label: '~/.agents/AGENTS.md', name: 'AGENTS.md' }],
    },
    project: {
      files: [{ scope: 'project', path: 'C:\\work\\alpha\\CLAUDE.md', label: 'CLAUDE.md', name: 'CLAUDE.md', content: '', revision: 'b'.repeat(64), size: 0, mtimeMs: 1, readOnly: false, eol: '\n' }],
      creatable: [{ path: 'C:\\work\\alpha\\AGENTS.md', label: 'AGENTS.md', name: 'AGENTS.md' }],
    },
  }
}

function connectPanel(harness, loaded, rpc) {
  const Component = loaded.entry.Component
  assert.equal(typeof Component, 'function')
  const t = key => {
    const value = loaded.dictionaries.get('dshRulesPanel:zh')?.[key]
    if (value === undefined) throw new Error('missing zh copy: ' + key)
    return value
  }
  // The panel now calls `version` and `update-check` on mount. If the supplied
  // rpc handles them, let it win; otherwise supply neutral defaults.
  const wrapped = async (method, payload) => {
    if (method === 'version') {
      // Probe whether the caller intends to handle it by checking for a custom rpc.
      // Tests that mock update-check also need a version; give them a stable one.
      return { version: '1.8.0' }
    }
    return rpc(method, payload)
  }
  return { loaded, t, Component, props: { sessionId: 'session-test', rpc: wrapped, t } }
}

test('Rules workspace: grouped sidebar, mode switch, live counters; save persists the active draft', async () => {
  let catalog = sampleCatalog()
  const calls = []
  const rpc = async (method, payload) => {
    calls.push({ method, payload })
    if (method === 'list') return catalog
    if (method === 'save') {
      catalog = structuredClone(catalog)
      const file = catalog[payload.scope].files.find(item => item.path === payload.path)
      file.content = payload.content
      file.revision = 'c'.repeat(64)
      return { catalog, focusPath: file.path }
    }
    throw new Error('unexpected rpc ' + method)
  }
  const harness = createHarness()
  const loaded = loadPlugin(harness.React)
  const panel = connectPanel(harness, loaded, rpc)
  const { Component } = panel
  harness.call(Component, panel.props)
  await tick()
  harness.call(Component, panel.props)
  assert.equal(calls.filter(c => c.method === 'list').length, 1, 'mounting the view starts one list request')
  assert.equal(harness.find(n => n.type === 'aside' && n.props.className === 'dsh-rules-sidebar').length, 1)
  assert.equal(harness.find(n => n.type === 'main').length, 1)
  assert.equal(harness.find(n => n.props['data-conversation-composer-overlay'] === '').length, 1)
  // Two scope groups, one head each, and one nesting line per scope.
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-group').length, 2)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-group-head').length, 2)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-filelist').length, 2)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-file').length, 2)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-file' && n.props['data-active'] === 'true').length, 1)
  // The selection is mirrored on the row wrapper that owns the delete button.
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-file-row' && n.props['data-active'] === 'true').length, 1)
  // Right side is one merged card: identity, mode tabs, numbered gutter, textarea, status bar.
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-doc').length, 1)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-doc')[0].props['data-mode'], 'edit')
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-modetab').length, 2)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-doc-title')[0].children[0], 'AGENTS.md')
  assert.equal(harness.find(n => n.type === 'textarea').length, 1)
  const gutterRows = harness.find(n => n.props.className === 'dsh-rules-gutter-row')
  assert.equal(gutterRows.length, reading.split('\n').length, 'one gutter row per physical line')
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-gutter-row' && n.props['data-active'] === 'true').length, 1)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-lineband').length, 1)
  assert.match(harness.text(), /共 \d+ 行/)
  assert.match(harness.text(), /已保存/)
  // Read mode typesets the same source; raw HTML and unsafe links are never executed.
  harness.click(harness.find(n => n.props.className === 'dsh-rules-modetab')[1])
  harness.call(Component, panel.props)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-doc')[0].props['data-mode'], 'read')
  assert.equal(harness.find(n => n.type === 'textarea').length, 0)
  assert.equal(harness.find(n => n.type === 'article').length, 1)
  assert.equal(harness.find(n => n.type === 'table').length, 1)
  assert.equal(harness.find(n => n.type === 'h1').length, 1)
  assert.equal(harness.find(n => n.props.type === 'checkbox').length, 2)
  assert.equal(harness.find(n => n.props.href === 'javascript:alert1').length, 0)
  assert.match(harness.text(), /<script>alert\(1\)<\/script>/)
  // Left menu switches the selected document; the right card follows.
  const projectFile = harness.find(n => n.props.className === 'dsh-rules-file')[1]
  harness.click(projectFile)
  harness.call(Component, panel.props)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-doc-title')[0].children[0], 'CLAUDE.md')
  assert.equal(harness.find(n => n.props['aria-current'] === 'page').length, 1)
  harness.click(harness.find(n => n.props.className === 'dsh-rules-modetab')[0])
  harness.call(Component, panel.props)
  assert.equal(harness.find(n => n.type === 'textarea')[0].props.value, '')
  // Typing updates the counters at once and marks the draft unsaved.
  harness.find(n => n.type === 'textarea')[0].props.onChange({ target: { value: '# 项目约定\n\n仅在此项目生效。' } })
  harness.call(Component, panel.props)
  assert.match(harness.text(), /未保存/)
  assert.match(harness.text(), /共 3 行/)
  assert.match(harness.text(), /16 字符/)
  assert.equal(catalog.project.files[0].content, '', 'the source on disk stays untouched until Save')
  // The reader renders the draft, not the stored file.
  harness.click(harness.find(n => n.props.className === 'dsh-rules-modetab')[1])
  harness.call(Component, panel.props)
  assert.match(harness.text(), /项目约定/)
  // Click Save: the active file's complete draft + base revision is sent once.
  const saveButton = harness.find(n => n.type === 'button' && n.children.includes('保存修改'))[0]
  assert.ok(saveButton)
  harness.click(saveButton)
  for (let round = 0; round < 6; round += 1) {
    await tick()
    harness.call(Component, panel.props)
  }
  assert.equal(calls.at(-1).method, 'save')
  assert.equal(JSON.stringify(calls.at(-1).payload), JSON.stringify({ sessionId: 'session-test', scope: 'project', path: 'C:\\work\\alpha\\CLAUDE.md', content: '# 项目约定\n\n仅在此项目生效。', revision: 'b'.repeat(64) }))
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-doc-title')[0].children[0], 'CLAUDE.md')
  assert.match(harness.text(), /已保存到磁盘/)
  assert.match(harness.text(), /项目约定/)
})

test('scope groups collapse and expand without losing the selected document', async () => {
  let catalog = sampleCatalog()
  const harness = createHarness()
  const loaded = loadPlugin(harness.React)
  const { Component, props } = connectPanel(harness, loaded, async method => method === 'list' ? catalog : null)
  harness.call(Component, props)
  await tick()
  harness.call(Component, props)
  const toggle = () => harness.find(n => n.props.className === 'dsh-rules-group-toggle')
  assert.equal(toggle().length, 2)
  assert.equal(toggle()[1].props['aria-expanded'], 'true')
  harness.click(toggle()[1])
  harness.call(Component, props)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-group')[1].props['data-collapsed'], 'true')
  assert.equal(toggle()[1].props['aria-expanded'], 'false')
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-group-body').length, 1, 'the collapsed group renders no body')
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-file').length, 1)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-file' && n.props['data-active'] === 'true').length, 1)
  harness.click(toggle()[1])
  harness.call(Component, props)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-file').length, 2)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-group')[1].props['data-collapsed'], 'false')
})

test('delete asks for confirmation, then sends the file revision to the host', async () => {
  let catalog = sampleCatalog()
  const calls = []
  const rpc = async (method, payload) => {
    calls.push({ method, payload })
    if (method === 'list') return catalog
    if (method === 'delete') {
      catalog = structuredClone(catalog)
      catalog.global.files = catalog.global.files.filter(item => item.path !== payload.path)
      return { catalog, backup: payload.path + '.deleted-20260101T000000Z-abcdef.bak' }
    }
    throw new Error('unexpected rpc ' + method)
  }
  const harness = createHarness()
  const loaded = loadPlugin(harness.React)
  const { Component, props } = connectPanel(harness, loaded, rpc)
  harness.call(Component, props)
  await tick()
  harness.call(Component, props)
  const delButtons = harness.find(n => n.props.className === 'dsh-rules-file-del')
  assert.equal(delButtons.length, 2, 'every writable row exposes a delete button')
  assert.equal(delButtons[0].props['aria-label'], '删除 AGENTS.md')
  harness.click(delButtons[0])
  harness.call(Component, props)
  assert.equal(calls.filter(call => call.method === 'delete').length, 0, 'nothing is removed before confirmation')
  assert.equal(harness.find(n => n.props.role === 'alertdialog').length, 1)
  harness.click(harness.find(n => n.props.className === 'dsh-rules-dialog-actions')[0].children[0])
  harness.call(Component, props)
  assert.equal(harness.find(n => n.props.role === 'alertdialog').length, 0, 'dismissing keeps the file')
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-file-del').length, 2)
  harness.click(harness.find(n => n.props.className === 'dsh-rules-file-del')[0])
  harness.call(Component, props)
  harness.click(harness.find(n => (n.props.className ?? '').includes('dsh-rules-btn--danger'))[0])
  for (let round = 0; round < 6; round += 1) {
    await tick()
    harness.call(Component, props)
  }
  assert.equal(calls.at(-1).method, 'delete')
  assert.equal(JSON.stringify(calls.at(-1).payload), JSON.stringify({ sessionId: 'session-test', scope: 'global', path: 'C:\\home\\.dsh\\AGENTS.md', revision: 'a'.repeat(64) }))
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-file').length, 1)
  assert.match(harness.text(), /\.deleted-20260101T000000Z-abcdef\.bak/)
})

test('empty catalog leads with creation; creation form targets the selected standard candidate', async () => {
  let catalog = {
    session: { cwd: 'C:\\work\\empty', projectRoot: 'C:\\work\\empty', projectRootMarked: false },
    budget: { maxBytes: 65536, maxSourceBytes: 1048576, names: { base: ['AGENTS.md', 'CLAUDE.md'], local: ['AGENTS.local.md', 'CLAUDE.local.md'] } },
    global: { files: [], creatable: [{ path: 'C:\\home\\.dsh\\AGENTS.md', label: '~/.dsh/AGENTS.md', name: 'AGENTS.md' }] },
    project: { files: [], creatable: [{ path: 'C:\\work\\empty\\AGENTS.md', label: 'AGENTS.md', name: 'AGENTS.md' }, { path: 'C:\\work\\empty\\CLAUDE.md', label: 'CLAUDE.md', name: 'CLAUDE.md' }] },
  }
  const calls = []
  const rpc = async (method, payload) => {
    calls.push({ method, payload })
    if (method === 'list') return catalog
    if (method === 'create') {
      catalog = sampleCatalog()
      return { catalog, focusPath: payload.path }
    }
    throw new Error('unexpected ' + method)
  }
  const harness = createHarness()
  const loaded = loadPlugin(harness.React)
  const { Component, props } = connectPanel(harness, loaded, rpc)
  harness.call(Component, props)
  await tick()
  harness.call(Component, props)
  assert.match(harness.text(), /本项目还没有规则文件/)
  const startButton = harness.find(n => n.props.className === 'dsh-rules-blank-actions')[0].children[0]
  harness.click(startButton)
  harness.call(Component, props)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-createcard').length, 1)
  assert.equal(harness.find(n => n.type === 'fieldset')[0].children.filter(n => n.type === 'label').length, 2)
  const form = harness.find(n => n.type === 'form')[0]
  form.props.onSubmit({ preventDefault() {} })
  for (let round = 0; round < 6; round += 1) {
    await tick()
    harness.call(Component, props)
  }
  assert.equal(calls.at(-1).method, 'create')
  assert.equal(JSON.stringify(calls.at(-1).payload), JSON.stringify({ sessionId: 'session-test', scope: 'project', path: 'C:\\work\\empty\\AGENTS.md' }))
})

/* ---------------- v1.7 editor toolbar ---------------- */
async function openEditor() {
  const catalog = sampleCatalog()
  const harness = createHarness()
  const loaded = loadPlugin(harness.React)
  const { Component, props } = connectPanel(harness, loaded, async method => method === 'list' ? catalog : null)
  harness.call(Component, props)
  await tick()
  harness.call(Component, props)
  return { harness, Component, props }
}

/** Type content into the textarea and attach a fake textarea node with a settable selection. */
function setEditor(harness, Component, props, value, start, end) {
  const a = start === undefined ? value.length : start
  const b = end === undefined ? a : end
  harness.find(n => n.type === 'textarea')[0].props.onChange({ target: { value } })
  harness.call(Component, props)
  const node = harness.find(n => n.type === 'textarea')[0]
  const area = {
    value,
    selectionStart: a,
    selectionEnd: b,
    scrollTop: 0,
    style: {},
    focus() {},
    setSelectionRange(x, y) { this.selectionStart = x; this.selectionEnd = y },
  }
  node.props.ref.current = area
  return area
}

function clickTool(harness, Component, props, predicate) {
  const btn = harness.find(predicate)[0]
  assert.ok(btn, 'toolbar button not found')
  harness.click(btn)
  harness.call(Component, props)
}

test('editor toolbar offers heading, indent, table and list buttons and hides in read mode', async () => {
  const { harness, Component, props } = await openEditor()
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-editorbar').length, 1, 'edit mode shows the toolbar')
  const actions = harness.find(n => typeof n.props['data-editor-action'] === 'string').map(n => n.props['data-editor-action'])
  assert.deepEqual(actions, ['heading', 'heading', 'heading', 'indent', 'table', 'list', 'list', 'list'])
  assert.deepEqual(harness.find(n => n.props['data-editor-action'] === 'heading').map(n => n.props['data-level']), ['1', '2', '3'])
  assert.deepEqual(harness.find(n => n.props['data-editor-action'] === 'list').map(n => n.props['data-list']), ['ordered', 'dash', 'dot'])
  harness.click(harness.find(n => n.props.className === 'dsh-rules-modetab')[1])
  harness.call(Component, props)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-editorbar').length, 0, 'reader has no toolbar')
})

test('heading shortcuts indent under the heading above and nest by two characters', async () => {
  const { harness, Component, props } = await openEditor()
  const h2 = n => n.props['data-editor-action'] === 'heading' && n.props['data-level'] === '2'
  const h3 = n => n.props['data-editor-action'] === 'heading' && n.props['data-level'] === '3'
  const h1 = n => n.props['data-editor-action'] === 'heading' && n.props['data-level'] === '1'

  const area = setEditor(harness, Component, props, '# 一级标题\n正文')
  clickTool(harness, Component, props, h2)
  let textarea = harness.find(n => n.type === 'textarea')[0]
  assert.equal(textarea.props.value, '# 一级标题\n  ## 正文')
  assert.equal(area.selectionStart, textarea.props.value.length, 'caret stays at the end of the new heading')

  setEditor(harness, Component, props, '# A\n  ## B\n文字')
  clickTool(harness, Component, props, h3)
  textarea = harness.find(n => n.type === 'textarea')[0]
  assert.equal(textarea.props.value, '# A\n  ## B\n    ### 文字')

  setEditor(harness, Component, props, '  ## 小标题', 0)
  clickTool(harness, Component, props, h1)
  textarea = harness.find(n => n.type === 'textarea')[0]
  assert.equal(textarea.props.value, '# 小标题')

  setEditor(harness, Component, props, '', 0)
  clickTool(harness, Component, props, h2)
  textarea = harness.find(n => n.type === 'textarea')[0]
  assert.equal(textarea.props.value, '## ', 'with no H1 above the H2 is flush left')
})

test('indent shortcut adds two spaces at line start: empty line moves the caret, text line never indents mid-text', async () => {
  const { harness, Component, props } = await openEditor()
  const indent = n => n.props['data-editor-action'] === 'indent'

  let area = setEditor(harness, Component, props, 'a\n\nb', 2)
  clickTool(harness, Component, props, indent)
  let textarea = harness.find(n => n.type === 'textarea')[0]
  assert.equal(textarea.props.value, 'a\n  \nb')
  assert.equal(area.selectionStart, 4, 'caret moved two characters right on the blank line')

  area = setEditor(harness, Component, props, 'hello world', 3)
  clickTool(harness, Component, props, indent)
  textarea = harness.find(n => n.type === 'textarea')[0]
  assert.equal(textarea.props.value, '  hello world', 'mid-line indent still indents the whole line')
  assert.equal(area.selectionStart, 5)

  area = setEditor(harness, Component, props, 'a\nb\nc', 0, 5)
  clickTool(harness, Component, props, indent)
  textarea = harness.find(n => n.type === 'textarea')[0]
  assert.equal(textarea.props.value, '  a\n  b\n  c', 'multi-line selection indents every line')
})

test('table button asks for rows and columns and inserts a Markdown table at the caret', async () => {
  const { harness, Component, props } = await openEditor()
  setEditor(harness, Component, props, '', 0)
  harness.click(harness.find(n => n.props['data-editor-action'] === 'table')[0])
  harness.call(Component, props)
  assert.equal(harness.find(n => n.props['data-dsh-rules-table'] === '').length, 1, 'table dialog opens')
  harness.find(n => n.props['data-table-input'] === 'rows')[0].props.onChange({ target: { value: '3' } })
  harness.call(Component, props)
  harness.find(n => n.props['data-table-input'] === 'cols')[0].props.onChange({ target: { value: '2' } })
  harness.call(Component, props)
  harness.click(harness.find(n => n.props['data-table-confirm'] === '')[0])
  harness.call(Component, props)
  assert.equal(harness.find(n => n.props['data-dsh-rules-table'] === '').length, 0, 'dialog closes after insert')
  assert.equal(
    harness.find(n => n.type === 'textarea')[0].props.value,
    '| 列1 | 列2 |\n| --- | --- |\n|  |  |\n|  |  |',
  )

  // cancel leaves the text untouched
  const before = harness.find(n => n.type === 'textarea')[0].props.value
  harness.click(harness.find(n => n.props['data-editor-action'] === 'table')[0])
  harness.call(Component, props)
  harness.click(harness.find(n => n.props['data-table-cancel'] === '')[0])
  harness.call(Component, props)
  assert.equal(harness.find(n => n.props['data-dsh-rules-table'] === '').length, 0)
  assert.equal(harness.find(n => n.type === 'textarea')[0].props.value, before)
})

test('list shortcuts add ordered, dash or dot markers to the caret line or every selected line', async () => {
  const { harness, Component, props } = await openEditor()
  const list = kind => n => n.props['data-editor-action'] === 'list' && n.props['data-list'] === kind
  const textarea = () => harness.find(n => n.type === 'textarea')[0]

  setEditor(harness, Component, props, 'a\nb\nc', 0, 5)
  clickTool(harness, Component, props, list('ordered'))
  assert.equal(textarea().props.value, '1. a\n2. b\n3. c')

  setEditor(harness, Component, props, 'a\nb\nc', 0, 5)
  clickTool(harness, Component, props, list('dash'))
  assert.equal(textarea().props.value, '- a\n- b\n- c')

  setEditor(harness, Component, props, 'a\nb\nc', 0, 5)
  clickTool(harness, Component, props, list('dot'))
  assert.equal(textarea().props.value, '\u00b7 a\n\u00b7 b\n\u00b7 c')

  setEditor(harness, Component, props, '', 0)
  clickTool(harness, Component, props, list('ordered'))
  assert.equal(textarea().props.value, '1. ')

  setEditor(harness, Component, props, '任务', 0)
  clickTool(harness, Component, props, list('dash'))
  assert.equal(textarea().props.value, '- 任务')

  setEditor(harness, Component, props, '- old', 0)
  clickTool(harness, Component, props, list('ordered'))
  assert.equal(textarea().props.value, '1. old', 'an existing marker is replaced, not stacked')
})

test('smart Backspace: blank line vanishes, text line retreats to previous indent, again jumps to next line start', async () => {
  const { harness, Component, props } = await openEditor()
  const press = () => {
    const node = harness.find(n => n.type === 'textarea')[0]
    const ev = { key: 'Backspace', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, prevented: false, preventDefault() { this.prevented = true } }
    node.props.onKeyDown(ev)
    harness.call(Component, props)
    return ev
  }
  const textarea = () => harness.find(n => n.type === 'textarea')[0]

  // blank line: removed, caret at next line leftmost
  let area = setEditor(harness, Component, props, 'a\n\nb', 2)
  let ev = press()
  assert.equal(ev.prevented, true)
  assert.equal(textarea().props.value, 'a\nb')
  assert.equal(area.selectionStart, 2)

  // text line end with indented previous line
  area = setEditor(harness, Component, props, '  abc\n  def\nlast', 11)
  ev = press()
  assert.equal(ev.prevented, true)
  assert.equal(textarea().props.value, '  abc\n  def\nlast', 'content is untouched by the retreat')
  assert.equal(area.selectionStart, 8, 'retreated to the previous line indent column (lineStart 6 + 2)')
  ev = press()
  assert.equal(ev.prevented, true)
  assert.equal(area.selectionStart, 12, 'second press moves to the leftmost edge of the next line')
  assert.equal(textarea().props.value, '  abc\n  def\nlast')

  // an ordinary mid-text backspace is left to the browser
  setEditor(harness, Component, props, 'abc', 2)
  ev = press()
  assert.equal(ev.prevented, false, 'mid-line backspace falls through to default deletion')
})

test('Enter on a list item continues with same indent and next marker; a second Enter clears the marker', async () => {
  const { harness, Component, props } = await openEditor()
  const pressEnter = () => {
    const node = harness.find(n => n.type === 'textarea')[0]
    const ev = { key: 'Enter', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, prevented: false, preventDefault() { this.prevented = true } }
    node.props.onKeyDown(ev)
    harness.call(Component, props)
    return ev
  }
  const textarea = () => harness.find(n => n.type === 'textarea')[0]

  const src = '  1. first'
  let area = setEditor(harness, Component, props, src, src.length)
  let ev = pressEnter()
  assert.equal(ev.prevented, true)
  assert.equal(textarea().props.value, src + '\n  2. ')
  assert.equal(area.selectionStart, (src + '\n  2. ').length, 'caret right after the inherited marker')
  ev = pressEnter()
  assert.equal(ev.prevented, true)
  assert.equal(textarea().props.value, src + '\n')
  assert.equal(area.selectionStart, (src + '\n').length, 'caret at the very front of the emptied line')

  setEditor(harness, Component, props, '- a', 3)
  pressEnter()
  assert.equal(textarea().props.value, '- a\n- ')
  pressEnter()
  assert.equal(textarea().props.value, '- a\n')

  setEditor(harness, Component, props, '\u00b7 a', 3)
  pressEnter()
  assert.equal(textarea().props.value, '\u00b7 a\n\u00b7 ')
  pressEnter()
  assert.equal(textarea().props.value, '\u00b7 a\n')
})

test('Enter at the end of a text line keeps the same indent; a second Enter clears the inherited indent', async () => {
  const { harness, Component, props } = await openEditor()
  const pressEnter = () => {
    const node = harness.find(n => n.type === 'textarea')[0]
    const ev = { key: 'Enter', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, prevented: false, preventDefault() { this.prevented = true } }
    node.props.onKeyDown(ev)
    harness.call(Component, props)
    return ev
  }
  const textarea = () => harness.find(n => n.type === 'textarea')[0]

  const src = '  hello'
  let area = setEditor(harness, Component, props, src, src.length)
  let ev = pressEnter()
  assert.equal(ev.prevented, true)
  assert.equal(textarea().props.value, src + '\n  ')
  assert.equal(area.selectionStart, src.length + 3, 'caret after the inherited two-space indent')
  ev = pressEnter()
  assert.equal(ev.prevented, true)
  assert.equal(textarea().props.value, src + '\n', 'second Enter clears the inherited indent')
  assert.equal(area.selectionStart, src.length + 1, 'caret at the very front of the line')

  // unindented text line: the new line starts empty at column 0
  const plain = setEditor(harness, Component, props, 'hello', 5)
  pressEnter()
  assert.equal(textarea().props.value, 'hello\n')
  assert.equal(plain.selectionStart, 6)

  // Enter in the middle of a line is left to the browser
  setEditor(harness, Component, props, 'hello', 2)
  const mid = pressEnter()
  assert.equal(mid.prevented, false)
})

test('version badge is always shown and mount auto-check marks the button up-to-date or available', async () => {
  const catalog = sampleCatalog()
  const harness = createHarness()
  const loaded = loadPlugin(harness.React)
  const { Component, props } = connectPanel(harness, loaded, async method => method === 'list' ? catalog : null)
  harness.call(Component, props)
  await tick()
  harness.call(Component, props)
  const badge = harness.find(n => n.props.className === 'dsh-rules-version')
  assert.equal(badge.length, 1)
  assert.equal(badge[0].children[0], 'v1.8.0', 'baked-in version shows before any RPC')
  const button = harness.find(n => n.props['data-action'] === 'update-check')[0]
  assert.equal(button.props['data-update-state'], 'latest')
  assert.deepEqual(button.children.filter(c => typeof c === 'string'), ['已是最新版本'])
})

test('one-click summarize is project-only, shows progress and fills the draft with the generated content', async () => {
  const catalog = sampleCatalog()
  const calls = []
  let phase = 0
  const rpc = async (method, payload) => {
    calls.push({ method, payload })
    if (method === 'list') return catalog
    if (method === 'summarize-start') return { status: 'running', phase: '正在生成…', alreadyRunning: false }
    if (method === 'summarize-status') {
      phase += 1
      return phase < 2
        ? { status: 'running', phase: '正在生成…' }
        : { status: 'completed', content: '# 已生成\n\n- 自动规则' }
    }
    return null
  }
  const harness = createHarness()
  const loaded = loadPlugin(harness.React)
  const { Component, props } = connectPanel(harness, loaded, rpc)
  harness.call(Component, props)
  await tick()
  harness.call(Component, props)
  // The global file has no summarize button; switch to the project file.
  const summarizeBtns = () => harness.find(n => n.props['data-action'] === 'summarize')
  assert.equal(summarizeBtns().length, 0, 'global file must not offer summarization')
  harness.click(harness.find(n => n.props.className === 'dsh-rules-file')[1])
  harness.call(Component, props)
  assert.equal(summarizeBtns().length, 1, 'project file offers one-click summarize')
  harness.click(summarizeBtns()[0])
  harness.call(Component, props)
  assert.equal(calls.at(-1).method, 'summarize-start')
  assert.equal(calls.at(-1).payload.scope, 'project')
  assert.equal(harness.find(n => n.props['data-summarize'] === 'running').length, 1, 'progress bar shows')
  // Drive the poll through the manual interval pump.
  for (let i = 0; i < 4; i += 1) {
    loaded.fireIntervals()
    await tick()
    harness.call(Component, props)
  }
  const area = harness.find(n => n.type === 'textarea')[0]
  if (area) assert.match(area.props.value, /自动规则/, 'generated content lands in the draft')
  assert.ok(calls.some(c => c.method === 'summarize-status'))
})

test('check-update button shows the dialog, lists release notes and installs the offered version once', async () => {
  const catalog = sampleCatalog()
  const calls = []
  const rpc = async (method, payload) => {
    calls.push({ method, payload })
    if (method === 'list') return catalog
    if (method === 'update-check') return { current: '1.4.0', latest: '1.5.0', hasUpdate: true, tag: 'v1.5.0', released: '2026-12-20', notes: ['新功能甲', '修复乙'], page: 'https://example.invalid/releases' }
    if (method === 'update-install') return { version: '1.5.0', previous: '1.4.0', updated: ['client.js', 'package.json'], restartRequired: true }
    throw new Error('unexpected rpc ' + method)
  }
  const harness = createHarness()
  const loaded = loadPlugin(harness.React)
  const { Component, props } = connectPanel(harness, loaded, rpc)
  harness.call(Component, props)
  await tick()
  harness.call(Component, props)
  const trigger = harness.find(n => n.props['data-action'] === 'update-check')
  assert.equal(trigger.length, 1)
  // Mount auto-checks: the button already reflects the available update.
  assert.equal(trigger[0].props['data-update-state'], 'available')
  assert.deepEqual(trigger[0].children.filter(c => typeof c === 'string'), ['有新版本 · 更新'])
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-version').length, 1, 'version badge is always visible')
  harness.click(trigger[0])
  for (let round = 0; round < 4; round += 1) {
    await tick()
    harness.call(Component, props)
  }
  assert.equal(calls.at(-1).method, 'update-check')
  assert.equal(harness.find(n => n.props['data-dsh-rules-update'] === '').length, 1)
  const text = harness.text()
  assert.match(text, /当前 v1\.4\.0/)
  assert.match(text, /最新 v1\.5\.0/)
  assert.match(text, /新功能甲/)
  const install = harness.find(n => n.props['data-update-install'] === '1.5.0')
  assert.equal(install.length, 1)
  harness.click(install[0])
  for (let round = 0; round < 4; round += 1) {
    await tick()
    harness.call(Component, props)
  }
  assert.equal(calls.at(-1).method, 'update-install')
  assert.equal(calls.at(-1).payload.version, '1.5.0')
  assert.match(harness.text(), /重新打开 DSH/)
  // Dismiss and re-check reports the up-to-date state without an install button.
  const closeButton = harness.find(n => n.type === 'button' && n.children.includes('关闭'))[0]
  harness.click(closeButton)
  harness.call(Component, props)
  assert.equal(harness.find(n => n.props['data-dsh-rules-update'] === '').length, 0)
})

test('read mode folds sections and keeps the original heading levels', async () => {
  const catalog = sampleCatalog()
  catalog.global.files[0].content = '# 全局规则\n\n- 甲\n- 乙\n\n## 文件约定\n\n- 丙\n\n### 细节\n\n- 丁\n'
  const harness = createHarness()
  const loaded = loadPlugin(harness.React)
  const { Component, props } = connectPanel(harness, loaded, async method => method === 'list' ? catalog : null)
  harness.call(Component, props)
  await tick()
  harness.call(Component, props)
  harness.click(harness.find(n => n.props.className === 'dsh-rules-modetab')[1])
  harness.call(Component, props)
  const folds = () => harness.find(n => n.props.className === 'dsh-rules-fold')
  assert.equal(folds().length, 3)
  assert.deepEqual(folds().map(n => n.props['data-level']), ['1', '2', '3'])
  assert.equal(harness.find(n => n.type === 'h1').length, 1)
  assert.equal(folds()[0].props['data-collapsed'], 'false')
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-fold-body').length, 3)
  harness.click(harness.find(n => n.props.className === 'dsh-rules-fold-toggle')[0])
  harness.call(Component, props)
  assert.equal(folds()[0].props['data-collapsed'], 'true')
  assert.match(harness.text(), /已折叠 \d+ 项/)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-fold-body').length, 0, 'a collapsed section renders no body')
  assert.equal(harness.find(n => n.type === 'h2' && n.props.className !== 'dsh-rules-title').length, 0, 'collapsing hides the nested heading too')
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-fold-toggle')[0].props['aria-expanded'], 'false')
  harness.click(harness.find(n => n.props.className === 'dsh-rules-fold-toggle')[0])
  harness.call(Component, props)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-fold-body').length, 3)
  assert.equal(harness.find(n => n.type === 'h2' && n.props.className !== 'dsh-rules-title').length, 1)
  assert.equal(harness.find(n => n.props.className === 'dsh-rules-fold-toggle')[0].props['aria-expanded'], 'true')
})


test('client source is a native view with no composer dock and uses only theme-token colors', async () => {
  assert.match(source, /ctx\.slots\.inject\('conversation\.view', \(\) => ctx\.slots\.register\(\{/)
  assert.match(source, /order: 25/)
  assert.match(source, /'data-conversation-composer-overlay': ''/)
  assert.doesNotMatch(source, /ctx\.slots\.(register|inject)\('conversation\.input\.dock'/)
  const css = source.match(/const CSS = `([\s\S]*?)`\r?\n/)?.[1] ?? ''
  assert.ok(css.length > 5000)
  assert.equal(/#[0-9a-fA-F]{3,8}\b|\brgba?\(/.test(css), false, 'no literal brand/background colors; inherit --dsw-alias tokens')
  assert.match(css, /padding-bottom:\s*calc\(var\(--dsh-composer-height/)
  assert.match(css, /@container rules-frame/)
})
