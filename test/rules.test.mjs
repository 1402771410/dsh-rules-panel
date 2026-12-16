import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile, symlink, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, name } from '../index.js'
import { RuleError, createRule, deleteRule, listRules, saveRule, resolveHomes } from '../rules.js'

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

test('manifest and metadata are valid', async () => {
  const root = new URL('../', import.meta.url)
  const pkg = await readJson(new URL('package.json', root))
  assert.equal(pkg.name, '@local/dsh-rules-panel')
  assert.equal(pkg.dsh.client.immediately, true)
  assert.equal(pkg.exports['./client'], './client.js')
  assert.ok(pkg.files.includes('rules.js'))
  assert.equal((await readJson(new URL('locale/zh.json', root))).meta.title, '规则面板')
  assert.equal((await readJson(new URL('locale/en.json', root))).meta.title, 'Rules panel')
  // DSH refuses the whole bundle ("skippedBundles") when engines.dsh rejects the runtime, and the
  // UI shows nothing at all. The range must admit the prerelease this plugin was verified on.
  // 1.3.0 shipped with ">=0.3.0", which excludes 0.3.0-rc.2 by semver and made the panel vanish.
  assert.equal(typeof pkg.engines?.dsh, 'string')
  assert.ok(!pkg.engines.dsh.includes('>='), 'do not use >= for the dsh engine; prereleases sort below the release')
  assert.match(pkg.engines.dsh, /^\^0\.3\.0-rc\.\d+$/, 'keep the prerelease suffix so 0.3.0-rc.x is accepted')
})

test('client registers a native Conversation View tab, not a composer dock', async () => {
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(source, /ctx\.slots\.inject\('conversation\.view', \(\) => ctx\.slots\.register\(\{/)
  assert.match(source, /name: 'conversation\.view',\s*id: 'dsh-rules-panel',[\s\S]{0,90}order: 25/)
  assert.match(source, /label: \(\) => t\('viewRules'\)/)
  assert.doesNotMatch(source, /ctx\.slots\.(register|inject)\('conversation\.input\.dock'/)
  assert.match(source, /useEffect\(\(\) => \{[\s\S]{0,500}void load\(true\)[\s\S]{0,200}\}, \[sessionId\]\)/)
})

test('global and project discovery, creating and saving real files', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'dsh-rules-panel-'))
  try {
    const dsh = join(fixture, 'dsh-home')
    const agents = join(fixture, 'agents-home')
    const project = join(fixture, 'project')
    const nested = join(project, 'sub')
    await mkdir(join(project, '.git'), { recursive: true })
    await mkdir(nested, { recursive: true })
    await mkdir(dsh, { recursive: true })
    await writeFile(join(dsh, 'AGENTS.md'), 'Global from DSH\r\nSecond line\r\n', 'utf8')
    await writeFile(join(project, 'AGENTS.md'), 'At project root\n', 'utf8')
    await writeFile(join(nested, 'CLAUDE.md'), 'Nested rule\n', 'utf8')
    const env = { DSH_HOME: dsh, DSH_AGENTS_HOME: agents }
    const sessionId = 'session-test'
    const catalog = await listRules({ sessionId, cwd: nested }, env)
    assert.equal(catalog.session.projectRoot, project)
    assert.equal(catalog.session.projectRootMarked, true)
    assert.deepEqual(catalog.global.files.map(file => file.path), [join(dsh, 'AGENTS.md')])
    assert.equal(catalog.global.files[0].content, 'Global from DSH\nSecond line\n')
    assert.deepEqual(catalog.global.creatable.map(file => file.path), [join(agents, 'AGENTS.md')])
    assert.deepEqual(catalog.project.files.map(file => file.label), ['AGENTS.md', 'sub/CLAUDE.md'])
    assert.equal(catalog.project.creatable.some(file => file.name === 'AGENTS.md'), false)
    assert.equal(catalog.project.creatable.some(file => file.name === 'CLAUDE.md'), true)
    const rootRule = catalog.project.files[0]
    const originalBytes = Buffer.from(await readFile(join(project, 'AGENTS.md')))
    await saveRule({ sessionId, cwd: nested, scope: 'project', path: rootRule.path, content: 'At project root\nEdited rule\n', revision: rootRule.revision }, env)
    const content = await readFile(join(project, 'AGENTS.md'), 'utf8')
    assert.equal(content, 'At project root\nEdited rule\n')
    // POSIX honours the requested permission bits; Windows only exposes synthetic mode bits.
    if (process.platform !== 'win32') assert.equal((await stat(join(project, 'AGENTS.md'))).mode & 0o777, 0o644)
    const globalRule = catalog.global.files[0]
    await saveRule({ sessionId, cwd: nested, scope: 'global', path: globalRule.path, content: 'Global from DSH\nSecond line\nUpdated\n', revision: globalRule.revision }, env)
    const globalBytes = await readFile(join(dsh, 'AGENTS.md'))
    assert.equal(globalBytes.toString('utf8'), 'Global from DSH\r\nSecond line\r\nUpdated\r\n')
    const globalNew = catalog.global.creatable[0]
    await createRule({ sessionId, cwd: nested, scope: 'global', path: globalNew.path }, env)
    const persisted = await listRules({ sessionId, cwd: nested }, env)
    assert.equal(persisted.global.files.length, 2)
    assert.equal(persisted.global.files[1].content, '')
    assert.equal(persisted.global.files[1].size, 0)
    assert.equal(await readFile(globalNew.path, 'utf8'), '')
    // Saving the newly added empty file through its revision.
    const empty = persisted.global.files[1]
    await saveRule({ sessionId, cwd: nested, scope: 'global', path: empty.path, content: 'Shared agents rule\n', revision: empty.revision }, env)
    const written = await listRules({ sessionId, cwd: nested }, env)
    assert.equal(written.global.files[1].content, 'Shared agents rule\n')
    assert.equal(originalBytes.toString('utf8'), 'At project root\n')
    assert.equal(written.project.files.length, 2)
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('missing project gets AGENTS.md only on create; conflicts and read-only files are refused', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'dsh-rules-panel-'))
  try {
    const dsh = join(fixture, 'dsh-home')
    const agents = join(fixture, 'agents-home')
    const project = join(fixture, 'project')
    await mkdir(project, { recursive: true })
    const env = { DSH_HOME: dsh, DSH_AGENTS_HOME: agents }
    const sessionId = 'session-test'
    let catalog = await listRules({ sessionId, cwd: project }, env)
    assert.equal(catalog.session.projectRoot, project)
    assert.equal(catalog.session.projectRootMarked, false)
    assert.deepEqual(catalog.project.files, [])
    await assert.rejects(stat(join(project, 'AGENTS.md')), { code: 'ENOENT' })
    assert.equal(catalog.project.creatable[0].name, 'AGENTS.md')
    await createRule({ sessionId, cwd: project, scope: 'project', path: catalog.project.creatable[0].path }, env)
    catalog = await listRules({ sessionId, cwd: project }, env)
    const newFile = catalog.project.files[0]
    assert.equal(newFile.content, '')
    await saveRule({ sessionId, cwd: project, scope: 'project', path: newFile.path, content: 'First rule\n', revision: newFile.revision }, env)
    await assert.rejects(saveRule({ sessionId, cwd: project, scope: 'project', path: newFile.path, content: 'stale write\n', revision: newFile.revision }, env), (error) => error instanceof RuleError && error.code === 'rules-panel/conflict')
    assert.equal(await readFile(newFile.path, 'utf8'), 'First rule\n')
    catalog = await listRules({ sessionId, cwd: project }, env)
    const revised = catalog.project.files[0]
    await writeFile(newFile.path, 'external change\n', 'utf8')
    await assert.rejects(saveRule({ sessionId, cwd: project, scope: 'project', path: newFile.path, content: 'overwrite\n', revision: revised.revision }, env), { code: 'rules-panel/conflict' })
    assert.equal(await readFile(newFile.path, 'utf8'), 'external change\n')
    await assert.rejects(createRule({ sessionId, cwd: project, scope: 'project', path: newFile.path }, env), { code: 'rules-panel/already-exists' })
    catalog = await listRules({ sessionId, cwd: project }, env)
    await assert.rejects(saveRule({ sessionId, cwd: project, scope: 'project', path: newFile.path, content: 'inject\n', revision: '0'.repeat(64) }, env), { code: 'rules-panel/conflict' })
    await assert.rejects(createRule({ sessionId, cwd: project, scope: 'project', path: join(project, 'evil.md') }, env), { code: 'rules-panel/invalid-target' })
    await assert.rejects(listRules({ sessionId, cwd: join(fixture, 'missing') }, env), { code: 'rules-panel/session-not-found' })
    // A file symlink is surfaced read-only, not written through.
    const link = join(project, 'AGENTS.local.md')
    await writeFile(join(fixture, 'real-local.md'), 'real content\n', 'utf8')
    try {
      await symlink(join(fixture, 'real-local.md'), link, 'file')
    } catch (error) {
      if (error.code !== 'EPERM') throw error
      // Unprivileged Windows accounts cannot create symlinks; the non-UTF-8 refusal covers read-only handling below.
    }
    if (await readFile(join(project, 'AGENTS.local.md'), 'utf8').catch(() => null) === 'real content\n') {
      catalog = await listRules({ sessionId, cwd: project }, env)
      const linked = catalog.project.files.find(file => file.name === 'AGENTS.local.md')
      assert.equal(linked.readOnly, true)
      assert.equal(linked.readOnlyCode, 'symlink')
      await assert.rejects(saveRule({ sessionId, cwd: project, scope: 'project', path: linked.path, content: 'changed\n', revision: linked.revision }, env), { code: 'rules-panel/read-only' })
      assert.equal(await readFile(join(fixture, 'real-local.md'), 'utf8'), 'real content\n')
    }
    // A binary file at a rule filename is listed for visibility but is never writable here.
    await writeFile(join(project, 'CLAUDE.local.md'), Buffer.from([0x00, 0xff, 0xfe, 0x41]))
    await assert.rejects(createRule({ sessionId, cwd: project, scope: 'project', path: join(project, 'CLAUDE.local.md') }, env), { code: 'rules-panel/already-exists' })
    const decoded = await listRules({ sessionId, cwd: project }, env)
    const binary = decoded.project.files.find(file => file.name === 'CLAUDE.local.md')
    if (binary !== undefined) {
      assert.equal(binary.readOnly, true)
      await assert.rejects(saveRule({ sessionId, cwd: project, scope: 'project', path: binary.path, content: 'changed\n', revision: binary.revision }, env), { code: 'rules-panel/read-only' })
    }
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('host handler restricts access to the owner and resolves the session directory', async () => {
  let registered
  const virtualDirectory = process.cwd()
  const session = { header: { cwd: virtualDirectory } }
  ctxDouble()
  function ctxDouble() {
    return {
      get(service) {
        if (service === 'agents') return { get: id => id === 'session-one' ? { session } : undefined }
        if (service === 'workingDirectory') return { get: s => s === session ? virtualDirectory : undefined }
        return undefined
      },
      inject(names, callback) { callback({ connection: { rpc: { handle(channel, fn) { registered = { channel, fn }; return Promise.resolve() } } } }) },
    }
  }
  apply(ctxDouble())
  assert.equal(name, 'dsh-rules-panel')
  assert.equal(registered.channel, '/dsh-rules-panel')
  const nonOwner = await registered.fn('list', { sessionId: 'session-one' }, new AbortController().signal, { principal: { kind: 'guest' } })
  assert.equal(nonOwner.ok, false)
  assert.equal(nonOwner.error.code, 'rules-panel/forbidden')
  const unsupported = await registered.fn('rewrite-any-path', { sessionId: 'session-one', path: 'C:\\anything' }, new AbortController().signal, { principal: { kind: 'owner' } })
  assert.equal(unsupported.ok, false)
  assert.equal(unsupported.error.code, 'rules-panel/unsupported')
  const missing = await registered.fn('list', { sessionId: 'other' }, new AbortController().signal, { principal: { kind: 'owner' } })
  assert.equal(missing.ok, false)
  assert.equal(missing.error.code, 'rules-panel/session-not-found')
  const owned = await registered.fn('list', { sessionId: 'session-one' }, new AbortController().signal, { principal: { kind: 'owner' } })
  assert.equal(owned.ok, true)
  assert.equal(owned.value.session.cwd, virtualDirectory)
})

test('DSH home env overrides expand and default without guessing project files', () => {
  const homes = resolveHomes({ DSH_HOME: '', DSH_AGENTS_HOME: '' })
  assert.equal(homes.dshHome, join(homes.home, '.dsh'))
  assert.equal(homes.agentsHome, join(homes.home, '.agents'))
})
test('deleting a rule file moves the bytes aside and never touches other files', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'dsh-rules-panel-'))
  try {
    const dsh = join(fixture, 'dsh-home')
    const agents = join(fixture, 'agents-home')
    const project = join(fixture, 'project')
    const nested = join(project, 'sub')
    await mkdir(join(project, '.git'), { recursive: true })
    await mkdir(nested, { recursive: true })
    await mkdir(dsh, { recursive: true })
    await writeFile(join(dsh, 'AGENTS.md'), 'Global rule\n', 'utf8')
    await writeFile(join(project, 'AGENTS.md'), 'Root rule\n', 'utf8')
    await writeFile(join(nested, 'CLAUDE.md'), 'Nested rule\r\nSecond line\r\n', 'utf8')
    const env = { DSH_HOME: dsh, DSH_AGENTS_HOME: agents }
    const sessionId = 'session-test'
    const catalog = await listRules({ sessionId, cwd: nested }, env)
    const target = catalog.project.files.find(file => file.label === 'sub/CLAUDE.md')
    const bytes = Buffer.from(await readFile(target.path))
    // A stale revision is refused before anything moves.
    await assert.rejects(deleteRule({ sessionId, cwd: nested, scope: 'project', path: target.path, revision: 'f'.repeat(64) }, env), { code: 'rules-panel/conflict' })
    assert.deepEqual(Buffer.from(await readFile(target.path)), bytes)
    // Bad scope, relative path and unknown targets are refused with precise codes.
    await assert.rejects(deleteRule({ sessionId, cwd: nested, scope: 'workspace', path: target.path }, env), { code: 'rules-panel/bad-request' })
    await assert.rejects(deleteRule({ sessionId, cwd: nested, scope: 'project', path: 'sub/CLAUDE.md' }, env), { code: 'rules-panel/bad-request' })
    await assert.rejects(deleteRule({ sessionId, cwd: nested, scope: 'project', path: join(nested, 'AGENTS.local.md') }, env), { code: 'rules-panel/not-found' })
    const removed = await deleteRule({ sessionId, cwd: nested, scope: 'project', path: target.path, revision: target.revision }, env)
    assert.equal(removed.path, target.path)
    assert.ok(removed.backup.startsWith(target.path + '.deleted-'), removed.backup)
    assert.ok(removed.backup.endsWith('.bak'), removed.backup)
    assert.deepEqual(Buffer.from(await readFile(removed.backup)), bytes, 'the backup keeps the original bytes')
    assert.equal(await readFile(target.path, 'utf8').catch(() => null), null)
    assert.equal(await readFile(join(project, 'AGENTS.md'), 'utf8'), 'Root rule\n', 'siblings are untouched')
    const after = await listRules({ sessionId, cwd: nested }, env)
    assert.deepEqual(after.project.files.map(file => file.label), ['AGENTS.md'])
    assert.deepEqual(after.project.creatable.map(file => file.path).filter(path => path === target.path), [], 'a removed nested rule is not offered as a create target')
    // Repeating the same delete is a clean not-found, not a second backup.
    await assert.rejects(deleteRule({ sessionId, cwd: nested, scope: 'project', path: target.path, revision: target.revision }, env), { code: 'rules-panel/not-found' })
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('deleting refuses read-only entries such as symlinked rule files', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'dsh-rules-panel-'))
  try {
    const dsh = join(fixture, 'dsh-home')
    const agents = join(fixture, 'agents-home')
    const project = join(fixture, 'project')
    await mkdir(join(project, '.git'), { recursive: true })
    await mkdir(dsh, { recursive: true })
    await writeFile(join(dsh, 'AGENTS.md'), 'Global rule\n', 'utf8')
    const real = join(fixture, 'real-local.md')
    await writeFile(real, 'real content\n', 'utf8')
    const link = join(project, 'AGENTS.local.md')
    try {
      await symlink(real, link, 'file')
    } catch (error) {
      if (error.code !== 'EPERM') throw error
      return
    }
    const env = { DSH_HOME: dsh, DSH_AGENTS_HOME: agents }
    const catalog = await listRules({ sessionId: 'session-test', cwd: project }, env)
    const linked = catalog.project.files.find(file => file.name === 'AGENTS.local.md')
    assert.equal(linked.readOnly, true)
    await assert.rejects(deleteRule({ sessionId: 'session-test', cwd: project, scope: 'project', path: linked.path, revision: linked.revision }, env), { code: 'rules-panel/read-only' })
    assert.equal(await readFile(real, 'utf8'), 'real content\n', 'the link target survives')
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('host handler serves delete through the owner-scoped channel', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'dsh-rules-panel-'))
  try {
    const dsh = join(fixture, 'dsh-home')
    const project = join(fixture, 'project')
    await mkdir(join(project, '.git'), { recursive: true })
    await mkdir(dsh, { recursive: true })
    await writeFile(join(dsh, 'AGENTS.md'), 'Global rule\n', 'utf8')
    await writeFile(join(project, 'AGENTS.md'), 'Project rule\n', 'utf8')
    process.env.DSH_HOME = dsh
    process.env.DSH_AGENTS_HOME = join(fixture, 'agents-home')
    let registered
    const session = { header: { cwd: project } }
    apply({
      get(service) {
        if (service === 'agents') return { get: id => id === 'session-one' ? { session } : undefined }
        if (service === 'workingDirectory') return { get: s => s === session ? project : undefined }
        return undefined
      },
      inject(names, callback) { callback({ connection: { rpc: { handle(channel, fn) { registered = { channel, fn }; return Promise.resolve() } } } }) },
    })
    const signal = new AbortController().signal
    const listed = await registered.fn('list', { sessionId: 'session-one' }, signal, { principal: { kind: 'owner' } })
    assert.equal(listed.ok, true)
    const target = listed.value.project.files.find(file => file.path === join(project, 'AGENTS.md'))
    const denied = await registered.fn('delete', { sessionId: 'session-one', scope: 'project', path: target.path, revision: target.revision }, signal, { principal: { kind: 'guest' } })
    assert.equal(denied.ok, false)
    assert.equal(denied.error.code, 'rules-panel/forbidden')
    const removed = await registered.fn('delete', { sessionId: 'session-one', scope: 'project', path: target.path, revision: target.revision }, signal, { principal: { kind: 'owner' } })
    assert.equal(removed.ok, true)
    assert.equal(removed.value.path, target.path)
    assert.deepEqual(removed.value.catalog.project.files, [])
    assert.ok(removed.value.backup.endsWith('.bak'))
  } finally {
    delete process.env.DSH_HOME
    delete process.env.DSH_AGENTS_HOME
    await rm(fixture, { recursive: true, force: true })
  }
})
