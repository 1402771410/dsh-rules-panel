/**
 * File-backed AGENTS.md discovery and editing for the Rules panel.
 *
 * The locations and precedence here mirror the installed
 * @deepseek-ai/dsh-agent-instructions discovery (files.ts / config.ts):
 * harness home, shared agents home, then project-root-to-cwd candidates.
 * This module owns only the small amount of persistence the panel needs.
 */
import { createHash, randomBytes } from 'node:crypto'
import { lstat, mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

export const CHANNEL = '/dsh-rules-panel'

// Installed defaults: dsh-base composes maxBytes: 65536; the loader schema
// defaults to AGENTS.md / CLAUDE.md, *.local.md overlays and the .git marker.
export const RULE_NAMES = ['AGENTS.md', 'CLAUDE.md']
export const LOCAL_RULE_NAMES = ['AGENTS.local.md', 'CLAUDE.local.md']
const ROOT_MARKERS = ['.git']
const MAX_CHAIN_BYTES = 65536
const MAX_SOURCE_BYTES = 1048576
const FORBIDDEN_SEGMENTS = new Set(['', '.', '..'])
const MISSING_CODES = new Set(['ENOENT', 'ENOTDIR'])

export class RuleError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'RuleError'
    this.code = code
  }
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function normalizeEol(text) {
  return text.replace(/\r\n?/g, '\n')
}

function withOriginalEol(text, sourceEol) {
  const normalized = normalizeEol(text)
  return sourceEol === '\r\n' ? normalized.replace(/\n/g, '\r\n') : normalized
}

function expandHome(value, home) {
  if (value === '~') return home
  if (value.startsWith('~/') || value.startsWith('~\\')) return resolve(home, value.slice(2))
  return resolve(value)
}

/**
 * Resolve the same two process-level roots as dsh-home-paths. There are no
 * configured homes for instruction loading: DSH_HOME then ~/.dsh, and
 * DSH_AGENTS_HOME then ~/.agents.
 */
export function resolveHomes(env = process.env) {
  const home = homedir()
  const dshRaw = env.DSH_HOME
  const agentsRaw = env.DSH_AGENTS_HOME
  const dshHome = typeof dshRaw === 'string' && dshRaw.trim() !== ''
    ? expandHome(dshRaw, home)
    : resolve(home, '.dsh')
  const agentsHome = typeof agentsRaw === 'string' && agentsRaw.trim() !== ''
    ? expandHome(agentsRaw, home)
    : resolve(home, '.agents')
  return { home, dshHome, agentsHome }
}

function globalLabel(root, envName, fallback) {
  return root === fallback ? `~/${fallback === resolve(homedir(), '.dsh') ? '.dsh' : '.agents'}/AGENTS.md` : `$${envName}/${'AGENTS.md'}`
}

async function lstatOptional(path) {
  try {
    return await lstat(path)
  } catch (error) {
    if (MISSING_CODES.has(error.code)) return null
    throw new RuleError('rules-panel/io', `无法检查规则文件 ${path}：${error.message}`)
  }
}

async function markerExists(path) {
  try {
    await stat(path)
    return true
  } catch (error) {
    if (MISSING_CODES.has(error.code)) return false
    throw new RuleError('rules-panel/io', `无法检查项目根标记 ${path}：${error.message}`)
  }
}

async function projectRootOf(cwd) {
  let current = resolve(cwd)
  for (;;) {
    for (const marker of ROOT_MARKERS) {
      if (await markerExists(join(current, marker))) {
        return { root: current, marked: true }
      }
    }
    const parent = dirname(current)
    if (parent === current) return { root: resolve(cwd), marked: false }
    current = parent
  }
}

function ancestorChain(root, cwd) {
  const chain = []
  let current = resolve(cwd)
  const base = resolve(root)
  while (current !== base) {
    chain.push(current)
    const parent = dirname(current)
    if (parent === current) break
    current = parent
  }
  chain.push(base)
  return chain.reverse()
}

function pathKey(path) {
  return process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path)
}

function relativeLabel(root, path) {
  return relative(resolve(root), path).split(sep).join('/')
}

async function readRuleFile(path, label, scope) {
  let info = await lstatOptional(path)
  if (info === null) return undefined
  // The loader ignores non-files at a candidate name.
  let followed
  try {
    followed = await stat(path)
  } catch (error) {
    if (MISSING_CODES.has(error.code)) return undefined
    throw new RuleError('rules-panel/io', `无法读取规则文件 ${path}：${error.message}`)
  }
  if (!followed.isFile()) return undefined

  let buffer
  try {
    buffer = await readFile(path)
  } catch (error) {
    if (MISSING_CODES.has(error.code)) return undefined
    throw new RuleError('rules-panel/io', `无法读取规则文件 ${path}：${error.message}`)
  }
  const text = buffer.toString('utf8')
  const validUtf8 = !buffer.includes(0) && Buffer.from(text, 'utf8').equals(buffer)
  let readOnlyCode
  if (info.isSymbolicLink()) readOnlyCode = 'symlink'
  else if (buffer.length > MAX_SOURCE_BYTES) readOnlyCode = 'too-large'
  else if (!validUtf8) readOnlyCode = 'invalid-utf8'
  return {
    scope,
    label,
    path,
    name: basename(path),
    content: readOnlyCode === undefined ? normalizeEol(text) : '',
    // Keep the original file's newline style when a real edit is saved.
    eol: buffer.includes(Buffer.from('\r\n')) ? '\r\n' : '\n',
    revision: sha256(buffer),
    size: buffer.length,
    mtimeMs: followed.mtimeMs,
    readOnly: readOnlyCode !== undefined,
    ...(readOnlyCode === undefined ? {} : { readOnlyCode }),
  }
}

async function discover({ sessionId, cwd }, env) {
  if (typeof sessionId !== 'string' || sessionId.length === 0 || sessionId.length > 256) {
    throw new RuleError('rules-panel/bad-request', '会话标识无效。')
  }
  if (typeof cwd !== 'string' || !isAbsolute(cwd)) {
    throw new RuleError('rules-panel/session-not-found', '当前会话没有可用的工作目录。')
  }
  let directory
  try {
    directory = await stat(cwd)
  } catch (error) {
    throw new RuleError('rules-panel/session-not-found', `当前会话目录不可用：${error.message}`)
  }
  if (!directory.isDirectory()) {
    throw new RuleError('rules-panel/session-not-found', '当前会话工作目录不是文件夹。')
  }

  const homes = resolveHomes(env)
  const globalCandidates = [
    {
      path: join(homes.dshHome, 'AGENTS.md'),
      label: globalLabel(homes.dshHome, 'DSH_HOME', resolve(homedir(), '.dsh')),
    },
    {
      path: join(homes.agentsHome, 'AGENTS.md'),
      label: globalLabel(homes.agentsHome, 'DSH_AGENTS_HOME', resolve(homedir(), '.agents')),
    },
  ]
  const globalFiles = []
  const globalSeen = new Set()
  for (const candidate of globalCandidates) {
    const key = pathKey(candidate.path)
    if (globalSeen.has(key)) continue
    globalSeen.add(key)
    const loaded = await readRuleFile(candidate.path, candidate.label, 'global')
    if (loaded !== undefined) globalFiles.push(loaded)
  }

  const { root, marked } = await projectRootOf(cwd)
  const projectFiles = []
  let creatableAtRoot = []
  for (const dir of ancestorChain(root, cwd)) {
    for (const candidate of [...RULE_NAMES, ...LOCAL_RULE_NAMES]) {
      if (FORBIDDEN_SEGMENTS.has(candidate) || /[\\/]/.test(candidate)) continue
      const path = join(dir, candidate)
      const existing = await readRuleFile(path, relativeLabel(root, path), 'project')
      if (existing !== undefined) {
        projectFiles.push(existing)
      } else if (dir === root && await lstatOptional(path) === null) {
        creatableAtRoot.push({ path, label: relativeLabel(root, path), name: candidate })
      }
    }
  }

  const globalExisting = new Set(globalFiles.map(file => pathKey(file.path)))
  return {
    session: {
      id: sessionId,
      cwd: resolve(cwd),
      projectRoot: root,
      projectRootMarked: marked,
    },
    budget: {
      maxBytes: MAX_CHAIN_BYTES,
      maxSourceBytes: MAX_SOURCE_BYTES,
      names: { base: RULE_NAMES, local: LOCAL_RULE_NAMES },
    },
    global: {
      files: globalFiles,
      creatable: globalCandidates.filter(candidate => !globalExisting.has(pathKey(candidate.path)))
        .filter((candidate, index, all) => all.findIndex(other => pathKey(other.path) === pathKey(candidate.path)) === index)
        .map(candidate => ({ path: candidate.path, label: candidate.label, name: 'AGENTS.md' })),
    },
    project: {
      files: projectFiles,
      creatable: creatableAtRoot,
    },
  }
}

const pendingWrites = new Map()

function serialized(path, operation) {
  const key = pathKey(path)
  const previous = pendingWrites.get(key) ?? Promise.resolve()
  const run = previous.catch(() => undefined).then(operation)
  const tail = run.catch(() => undefined).finally(() => {
    if (pendingWrites.get(key) === tail) pendingWrites.delete(key)
  })
  pendingWrites.set(key, tail)
  return run
}

async function waitForWrites() {
  await Promise.all([...pendingWrites.values()])
}

async function renameWithRetry(from, to) {
  const delays = [15, 30, 60, 120, 240, 480]
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(from, to)
      return
    } catch (error) {
      if (!['EACCES', 'EBUSY', 'EPERM'].includes(error.code) || attempt >= delays.length) throw error
      await new Promise(resolveDelay => setTimeout(resolveDelay, delays[attempt]))
    }
  }
}

/** Complete-content sibling temp + rename, with bounded Windows sharing retries. */
async function atomicReplace(filename, content, mode) {
  const temp = `${filename}.${randomBytes(6).toString('hex')}.tmp`
  let handle
  try {
    handle = await open(temp, 'wx', mode)
    await handle.writeFile(content, 'utf8')
    await handle.close()
    handle = undefined
    await renameWithRetry(temp, filename)
  } catch (error) {
    if (handle !== undefined) await handle.close().catch(() => undefined)
    await rm(temp, { force: true }).catch(() => undefined)
    throw error
  }
}

function checkScopePath(scope, path) {
  if (scope !== 'global' && scope !== 'project') {
    throw new RuleError('rules-panel/bad-request', '规则范围必须是全局或项目。')
  }
  if (typeof path !== 'string' || path.length === 0 || path.length > 4096 || !isAbsolute(path)) {
    throw new RuleError('rules-panel/bad-request', '规则文件路径无效。')
  }
}

/** Read the currently applicable candidate files from their real locations. */
export async function listRules(input, env = process.env) {
  await waitForWrites()
  return discover(input, env)
}

/** Save one existing rule file, refusing stale revisions and read-only files. */
export async function saveRule(input, env = process.env) {
  const { sessionId, cwd, scope, path, content, revision } = input ?? {}
  checkScopePath(scope, path)
  if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision)) {
    throw new RuleError('rules-panel/bad-request', '缺少有效的文件版本，请重新载入后重试。')
  }
  if (typeof content !== 'string' || content.includes('\0')) {
    throw new RuleError('rules-panel/bad-request', '规则内容必须是 UTF-8 文本。')
  }
  if (Buffer.byteLength(content, 'utf8') > MAX_SOURCE_BYTES) {
    throw new RuleError('rules-panel/too-large', '规则内容超过加载器单文件上限 1 MiB，保存后会被忽略。')
  }
  return serialized(path, async () => {
    const catalog = await discover({ sessionId, cwd }, env)
    const entry = catalog[scope].files.find(file => file.path === path)
    if (entry === undefined) {
      throw new RuleError('rules-panel/not-found', '该规则文件已不存在或不再加载，请重新载入。')
    }
    if (entry.readOnly) {
      throw new RuleError('rules-panel/read-only', '该规则文件当前为只读，请在原位置编辑。')
    }
    if (entry.revision !== revision) {
      throw new RuleError('rules-panel/conflict', '文件已被其他位置修改，请重新载入后再编辑。')
    }
    const info = await lstatOptional(path)
    if (info === null || !info.isFile() || info.isSymbolicLink()) {
      throw new RuleError('rules-panel/conflict', '规则文件在保存前发生了变化，请重新载入。')
    }
    let current
    try {
      current = await readFile(path)
    } catch (error) {
      if (MISSING_CODES.has(error.code)) throw new RuleError('rules-panel/conflict', '规则文件在保存前已不存在，请重新载入。')
      throw error
    }
    if (sha256(current) !== revision) {
      throw new RuleError('rules-panel/conflict', '文件已被其他位置修改，请重新载入后再编辑。')
    }
    const text = withOriginalEol(content, entry.eol)
    if (Buffer.from(text, 'utf8').toString('utf8') !== text) {
      throw new RuleError('rules-panel/bad-request', '规则内容包含无法写入的文本，请检查编码。')
    }
    try {
      await atomicReplace(path, text, (info.mode & 0o777) || 0o644)
    } catch (error) {
      throw new RuleError('rules-panel/io', `无法保存规则文件：${error.message}`)
    }
    return { path }
  })
}

/** Add a standard candidate rule file at its canonical, currently absent path. */
export async function createRule(input, env = process.env) {
  const { sessionId, cwd, scope, path } = input ?? {}
  checkScopePath(scope, path)
  return serialized(path, async () => {
    const catalog = await discover({ sessionId, cwd }, env)
    if (catalog[scope].files.some(file => file.path === path)) {
      throw new RuleError('rules-panel/already-exists', '该规则文件已存在，请直接编辑。')
    }
    if (!catalog[scope].creatable.some(candidate => candidate.path === path)) {
      throw new RuleError('rules-panel/invalid-target', '只能添加当前规则链中受支持的规则文件名。')
    }
    try {
      await mkdir(dirname(path), { recursive: true, mode: 0o755 })
      await writeFile(path, '', { encoding: 'utf8', flag: 'wx', mode: 0o644 })
    } catch (error) {
      if (error.code === 'EEXIST') {
        throw new RuleError('rules-panel/already-exists', '该规则文件已存在，请刷新后查看。')
      }
      throw new RuleError('rules-panel/io', `无法创建规则文件：${error.message}`)
    }
    return { path }
  })
}

/**
 * Remove one rule file from the chain by moving it aside: the bytes are kept in
 * a sibling \`.deleted-<stamp>-<rand>.bak\` file so the removal is reversible by hand.
 */
export async function deleteRule(input, env = process.env) {
  const { sessionId, cwd, scope, path, revision } = input ?? {}
  checkScopePath(scope, path)
  return serialized(path, async () => {
    const catalog = await discover({ sessionId, cwd }, env)
    const file = catalog[scope].files.find(item => item.path === path)
    if (file === undefined) {
      throw new RuleError('rules-panel/not-found', '规则文件已不存在或不在当前加载链中，请刷新后重试。')
    }
    if (file.readOnly) {
      throw new RuleError('rules-panel/read-only', '该文件是只读的或不是普通文件，不能从这里删除。')
    }
    if (typeof revision === 'string' && revision.length > 0 && revision !== file.revision) {
      throw new RuleError('rules-panel/conflict', '规则文件已被其他位置修改，请刷新确认后再删除。')
    }
    const info = await lstatOptional(path)
    if (info === null || !info.isFile() || info.isSymbolicLink()) {
      throw new RuleError('rules-panel/conflict', '规则文件在删除前发生了变化，请刷新后重试。')
    }
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
    const backup = `${path}.deleted-${stamp}-${randomBytes(3).toString('hex')}.bak`
    try {
      await renameWithRetry(path, backup)
    } catch (error) {
      throw new RuleError('rules-panel/io', `无法删除规则文件：${error.message}`)
    }
    return { path, backup }
  })
}
