import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startSummarize, summarizeStatus, cancelSummarize, _clearSummaries, buildPrompt, normalizeOutput } from '../summarize.js'
import { RuleError } from '../rules.js'

const tick = ms => new Promise(r => setTimeout(r, ms))

function makeCtx({ provider = 'deepseek', model = 'test-model', delay = 0, fail = false } = {}) {
  const calls = []
  const llm = {
    async prepareCall(config) {
      calls.push({ prepare: config })
      return {
        config,
        async *stream(options) {
          calls.push({ stream: options })
          if (delay) await tick(delay)
          if (fail) {
            yield { type: 'finish', reason: { kind: 'error', failure: { code: 'X', message: 'boom' } } }
            return
          }
          yield { type: 'text-delta', index: 0, text: '# 项目规则\n\n- 用 pnpm 安装依赖。' }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }
  return {
    calls,
    ctx: {
      get(service) {
        if (service === 'llm') return llm
        if (service === 'agentDefaultModel') return { currentSelection: () => ({ provider, model }) }
        return undefined
      },
    },
  }
}

function makeSession(history = []) {
  return {
    header: { cwd: '' },
    deriveMessages() {
      return history.map((text, i) => ({
        role: i % 2 === 0 ? 'user' : 'assistant',
        content: [{ type: 'text', text }],
      }))
    },
  }
}

test('buildPrompt includes rules, project files and conversation history', () => {
  const prompt = buildPrompt({
    cwd: '/p/sub', root: '/p',
    rules: [{ path: '/p/AGENTS.md', text: 'existing rule' }],
    files: [{ path: 'src/index.js', text: 'console.log(1)' }],
    history: [{ role: 'user', text: 'use tabs' }],
  })
  assert.match(prompt, /existing rule/)
  assert.match(prompt, /src\/index\.js/)
  assert.match(prompt, /use tabs/)
  assert.match(prompt, /只输出 Markdown/)
})

test('normalizeOutput strips code fences and guarantees a heading', () => {
  assert.equal(normalizeOutput('- rule'), '# 项目规则\n\n- rule\n')
  assert.equal(normalizeOutput('```markdown\n# Title\n\n- x\n```'), '# Title\n\n- x\n')
})

test('startSummarize runs in the background and completes into a draft', async () => {
  _clearSummaries()
  const fixture = await mkdtemp(join(tmpdir(), 'rules-sum-'))
  try {
    await mkdir(join(fixture, '.git'))
    await writeFile(join(fixture, 'package.json'), JSON.stringify({ scripts: { test: 'node --test' } }))
    await writeFile(join(fixture, 'README.md'), '# Demo\n\nA sample project.')
    await writeFile(join(fixture, 'AGENTS.md'), '# 现有\n\n- 保持简洁')
    const { ctx, calls } = makeCtx()
    const path = join(fixture, 'AGENTS.md')
    const started = startSummarize(ctx, { sessionId: 's1', path, session: makeSession(['用 pnpm']), cwd: fixture })
    assert.equal(started.status, 'running')
    assert.equal(started.alreadyRunning, false)
    // A second start on the same key is refused.
    const again = startSummarize(ctx, { sessionId: 's1', path, session: makeSession(), cwd: fixture })
    assert.equal(again.alreadyRunning, true)
    for (let i = 0; i < 30 && summarizeStatus('s1', path).status === 'running'; i += 1) await tick(10)
    const status = summarizeStatus('s1', path)
    assert.equal(status.status, 'completed', status.error || '')
    assert.match(status.content, /# 项目规则/)
    assert.match(status.content, /pnpm/)
    assert.ok(calls.some(c => c.prepare && c.prepare.provider === 'deepseek'))
    const streamCall = calls.find(c => c.stream)
    assert.ok(streamCall.stream.messages[0].content[0].text.includes('现有'))
  } finally {
    _clearSummaries()
    await rm(fixture, { recursive: true, force: true })
  }
})

test('cancelSummarize stops an in-flight run', async () => {
  _clearSummaries()
  const fixture = await mkdtemp(join(tmpdir(), 'rules-sum-'))
  try {
    await mkdir(join(fixture, '.git'))
    const { ctx } = makeCtx({ delay: 500 })
    const path = join(fixture, 'AGENTS.md')
    startSummarize(ctx, { sessionId: 's2', path, session: makeSession(), cwd: fixture })
    await tick(10)
    assert.equal(cancelSummarize('s2', path), true)
    assert.equal(summarizeStatus('s2', path).status, 'cancelled')
    assert.equal(cancelSummarize('s2', path), false, 'nothing left to cancel')
  } finally {
    _clearSummaries()
    await rm(fixture, { recursive: true, force: true })
  }
})

test('a failed model run surfaces as failed, and a missing model is a stable RuleError', async () => {
  _clearSummaries()
  const fixture = await mkdtemp(join(tmpdir(), 'rules-sum-'))
  try {
    await mkdir(join(fixture, '.git'))
    const failed = makeCtx({ fail: true })
    const path = join(fixture, 'AGENTS.md')
    startSummarize(failed.ctx, { sessionId: 's3', path, session: makeSession(), cwd: fixture })
    for (let i = 0; i < 30 && summarizeStatus('s3', path).status === 'running'; i += 1) await tick(10)
    assert.equal(summarizeStatus('s3', path).status, 'failed')
    const noModel = {
      get(service) { return service === 'llm' ? makeCtx().ctx.get('llm') : undefined },
    }
    const path2 = join(fixture, 'CLAUDE.md')
    startSummarize(noModel, { sessionId: 's4', path: path2, session: makeSession(), cwd: fixture })
    for (let i = 0; i < 30 && summarizeStatus('s4', path2).status === 'running'; i += 1) await tick(10)
    assert.equal(summarizeStatus('s4', path2).status, 'failed')
    assert.match(summarizeStatus('s4', path2).error, /默认模型/)
  } finally {
    _clearSummaries()
    await rm(fixture, { recursive: true, force: true })
  }
})
