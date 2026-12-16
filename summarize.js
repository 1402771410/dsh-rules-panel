/**
 * Background "one-click rules" summarizer for the Rules panel.
 *
 * Given a session, it gathers (a) the project's existing AGENTS/CLAUDE rule
 * chain and (b) the recent human/model conversation from that session, asks
 * the configured default model to write a concise project rule file, and
 * keeps the result as a *draft* — the caller decides whether to save it.
 *
 * The work runs outside the page lifecycle: state lives in this module, keyed
 * by session id, so closing/reopening the Rules tab or the browser window does
 * not stop it. A matching cancel() aborts the in-flight LLM call.
 */
import { readFile, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { RuleError } from './rules.js'

const RULE_NAMES = ['AGENTS.md', 'CLAUDE.md']
const LOCAL_RULE_NAMES = ['AGENTS.local.md', 'CLAUDE.local.md']
const MAX_SOURCE_BYTES = 1_048_576
const MAX_RULE_CHARS = 48_000
const MAX_HISTORY_CHARS = 48_000
const MAX_OUTPUT_TOKENS = 4096

/** id -> { status, phase, content, error, startedAt, finishedAt, controller } */
const tasks = new Map()

function nowIso() {
  return new Date().toISOString()
}

function keyOf(sessionId, path) {
  return sessionId + '\u0000' + path
}

async function walkRules(dir, out, depth = 0) {
  if (out.length >= 40 || depth > 4) return
  for (const name of [...RULE_NAMES, ...LOCAL_RULE_NAMES]) {
    const file = join(dir, name)
    try {
      const info = await stat(file)
      if (!info.isFile() || info.size > MAX_SOURCE_BYTES) continue
      const text = await readFile(file, 'utf8')
      out.push({ path: file, text })
    } catch {
      /* candidate absent */
    }
  }
}

async function projectRootOf(cwd) {
  let current = cwd
  for (;;) {
    try {
      await stat(join(current, '.git'))
      return current
    } catch {
      /* keep walking */
    }
    const parent = join(current, '..')
    if (parent === current) return cwd
    current = parent
  }
}

/** Collect a bounded sample of source files (code + docs) from the project. */
async function collectProjectFiles(cwd, root) {
  const files = []
  const docs = ['README.md', 'package.json']
  for (const name of docs) {
    try {
      const info = await stat(join(root, name))
      if (info.isFile() && info.size <= MAX_SOURCE_BYTES) {
        files.push({ path: name, text: await readFile(join(root, name), 'utf8') })
      }
    } catch {
      /* absent */
    }
  }
  const exts = /\.(md|txt|json|ya?ml|ts|tsx|js|jsx|py|go|rs|java|css|html)$/i
  const skip = new Set(['node_modules', '.git', 'dist', 'build', 'vendor', '_v12', '.src', 'docs', 'test', 'tests'])
  async function walk(dir, depth = 0) {
    if (files.length >= 24 || depth > 3) return
    let entries = []
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (files.length >= 24) break
      if (entry.isDirectory()) {
        if (!skip.has(entry.name) && !entry.name.startsWith('.')) await walk(join(dir, entry.name), depth + 1)
      } else if (entry.isFile() && exts.test(entry.name)) {
        const info = await stat(join(dir, entry.name)).catch(() => null)
        if (info && info.size <= 200_000) {
          const text = await readFile(join(dir, entry.name), 'utf8').catch(() => '')
          if (text) files.push({ path: join(dir, entry.name).slice(root.length + 1), text: text.slice(0, 6000) })
        }
      }
    }
  }
  await walk(cwd === root ? cwd : cwd)
  if (cwd !== root) await walk(root)
  return files
}

function conversationDigest(session) {
  if (!session || typeof session.deriveMessages !== 'function') return []
  let messages = []
  try {
    messages = session.deriveMessages()
  } catch {
    return []
  }
  const out = []
  for (const message of messages) {
    const role = message && message.role
    if (role !== 'user' && role !== 'assistant') continue
    const blocks = Array.isArray(message.content) ? message.content : []
    const text = blocks.filter(block => block && block.type === 'text').map(block => block.text).join('\n').trim()
    if (!text) continue
    if (role === 'assistant' && /^</.test(text) && text.length > 400) continue
    out.push({ role, text: text.slice(0, 4000) })
  }
  return out.slice(-24)
}

function clip(text, max) {
  return text.length > max ? text.slice(0, max) + '\n…（已截断）' : text
}

export function buildPrompt({ cwd, root, rules, files, history }) {
  const parts = []
  parts.push('你要为当前项目撰写一份 AGENTS.md 规则文件。目标读者是本项目的 AI 助手：规则应具体、可执行、可验证。')
  parts.push('\n## 输出要求')
  parts.push('- 只输出 Markdown 规则正文，不要解释、不要包裹代码块、不要寒暄。')
  parts.push('- 用简体中文。以一级标题开头，按主题分节，用 - 条目写规则。')
  parts.push('- 只写能从下面的项目文件或历史对话中得到依据的约定；没有依据就不要编造。')
  parts.push('- 覆盖：项目目标/技术栈、构建与测试命令、目录与代码风格、需要遵守的注意事项。若历史对话里用户反复强调某做法，把它写成规则。')
  parts.push('- 不要写死本机绝对路径、密钥、令牌或个人隐私。')
  parts.push('\n## 工作目录\n' + cwd + '\n## 项目根\n' + root)
  if (rules.length) {
    const body = rules.map(item => '### ' + item.path + '\n' + clip(item.text, 12_000)).join('\n\n')
    parts.push('\n## 现有规则文件（请在其基础上整理、补全，不要凭空推翻）\n' + clip(body, MAX_RULE_CHARS))
  } else {
    parts.push('\n## 现有规则文件\n（当前没有任何规则文件，请从零撰写）')
  }
  if (files.length) {
    const body = files.map(item => '### ' + item.path + '\n' + clip(item.text, 4000)).join('\n\n')
    parts.push('\n## 项目文件样本（代码与文档）\n' + clip(body, MAX_RULE_CHARS))
  }
  if (history.length) {
    const body = history.map(item => (item.role === 'user' ? '用户' : '助手') + '：' + item.text).join('\n\n')
    parts.push('\n## 历史对话摘要（用户的要求优先）\n' + clip(body, MAX_HISTORY_CHARS))
  }
  return parts.join('\n')
}

/** Assemble text from an llm.stream() chunk iterable. */
async function collectStream(stream, signal) {
  let text = ''
  let finishReason = null
  for await (const chunk of stream) {
    if (signal && signal.aborted) break
    if (chunk && chunk.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text
    else if (chunk && chunk.type === 'finish') finishReason = chunk.reason
    else if (chunk && chunk.type === 'block-end' && chunk.block && chunk.block.type === 'text' && !text) text = chunk.block.text || ''
  }
  return { text, finishReason }
}

export function normalizeOutput(text) {
  let out = String(text || '').trim()
  if (out.startsWith('```')) {
    out = out.replace(/^```[\w-]*\r?\n?/, '').replace(/```\s*$/, '').trim()
  }
  if (!out.startsWith('#')) out = '# 项目规则\n\n' + out
  return out + '\n'
}

export function summarizeStatus(sessionId, path) {
  const task = tasks.get(keyOf(sessionId, path))
  if (!task) return { status: 'idle' }
  return {
    status: task.status,
    phase: task.phase,
    content: task.status === 'completed' ? task.content : undefined,
    error: task.status === 'failed' ? task.error : undefined,
    startedAt: task.startedAt,
    finishedAt: task.finishedAt,
  }
}

/**
 * Start a background summarization for a PROJECT-scope rule file. Refuses a
 * second concurrent run for the same (session, path) so the UI cannot spawn
 * duplicate LLM calls.
 */
export function startSummarize(ctx, { sessionId, path, session, cwd }) {
  if (typeof sessionId !== 'string' || !sessionId) throw new RuleError('rules-panel/bad-request', '会话标识无效。')
  if (typeof path !== 'string' || !path) throw new RuleError('rules-panel/bad-request', '缺少目标规则文件。')
  if (typeof cwd !== 'string' || !cwd) throw new RuleError('rules-panel/session-not-found', '当前会话没有工作目录。')
  const key = keyOf(sessionId, path)
  const previous = tasks.get(key)
  if (previous && (previous.status === 'running' || previous.status === 'starting')) {
    return { status: previous.status, phase: previous.phase, alreadyRunning: true }
  }
  const controller = new AbortController()
  const task = {
    status: 'running',
    phase: '正在收集项目文件与历史对话…',
    content: null,
    error: null,
    startedAt: nowIso(),
    finishedAt: null,
    controller,
  }
  tasks.set(key, task)

  // Fire-and-forget: deliberately not awaited by the RPC caller. Closing the
  // page has no effect because this promise is owned by the Host process.
  void (async () => {
    try {
      const root = await projectRootOf(cwd)
      const rules = []
      await walkRules(root, rules)
      task.phase = '正在分析代码与文档…'
      const files = await collectProjectFiles(cwd, root)
      const history = conversationDigest(session)
      const prompt = buildPrompt({ cwd, root, rules, files, history })

      const model = typeof ctx.get === 'function' ? ctx.get('agentDefaultModel') : undefined
      const selection = model && typeof model.currentSelection === 'function' ? model.currentSelection() : null
      const provider = selection && selection.provider
      const name = selection && selection.model
      const llm = typeof ctx.get === 'function' ? ctx.get('llm') : undefined
      if (!llm || !provider || !name) throw new RuleError('rules-panel/summarize-no-model', '没有可用的默认模型，请先在设置里选择模型。')

      task.phase = '正在生成规则（可随时取消）…'
      const prepared = await llm.prepareCall({ provider, model: name, maxTokens: MAX_OUTPUT_TOKENS }, controller.signal)
      const result = await collectStream(prepared.stream({
        ...prepared.config,
        messages: [{
          role: 'user',
          content: [{ type: 'text', text: prompt }],
          source: { kind: 'dsh-rules-panel-summarize' },
        }],
        system: '你是严谨的项目规则撰写助手。只输出 Markdown 规则正文，不要解释或代码块围栏。',
        sessionId,
        purpose: 'session-title',
        signal: controller.signal,
      }), controller.signal)

      if (controller.signal.aborted) {
        task.status = 'cancelled'
        task.phase = '已取消'
        task.finishedAt = nowIso()
        return
      }
      if (result.finishReason && result.finishReason.kind === 'error') {
        throw new Error(result.finishReason.failure?.message || '模型生成失败')
      }
      task.content = normalizeOutput(result.text)
      task.status = 'completed'
      task.phase = '已完成'
      task.finishedAt = nowIso()
    } catch (error) {
      if (controller.signal.aborted || (error && error.name === 'AbortError')) {
        task.status = 'cancelled'
        task.phase = '已取消'
      } else {
        task.status = 'failed'
        task.phase = '失败'
        task.error = error instanceof Error ? error.message : String(error)
      }
      task.finishedAt = nowIso()
    } finally {
      task.controller = null
    }
  })()
  return { status: 'running', phase: task.phase, alreadyRunning: false }
}

/** Cancel an in-flight summarization. Returns false when nothing was running. */
export function cancelSummarize(sessionId, path) {
  const task = tasks.get(keyOf(sessionId, path))
  if (!task || (task.status !== 'running' && task.status !== 'starting')) return false
  if (task.controller) task.controller.abort(new Error('cancelled by user'))
  task.status = 'cancelled'
  task.phase = '已取消'
  task.finishedAt = nowIso()
  task.controller = null
  return true
}

/** Test hook: clear all in-memory tasks. */
export function _clearSummaries() {
  tasks.clear()
}
