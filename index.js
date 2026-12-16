/** Host half: owner-only rule operations on a Connection RPC channel. */
import { CHANNEL, RuleError, createRule, deleteRule, listRules, saveRule } from './rules.js'

export const name = 'dsh-rules-panel'

function failure(code, message) {
  return { ok: false, error: { code, message, details: {} } }
}

function readPayload(payload) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new RuleError('rules-panel/bad-request', '请求内容无效。')
  }
  if (typeof payload.sessionId !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(payload.sessionId)) {
    throw new RuleError('rules-panel/bad-request', '会话标识无效。')
  }
  return payload
}

export function apply(ctx) {
  const sessionDirectory = (sessionId) => {
    const agent = ctx.get('agents')?.get(sessionId)
    const session = agent?.session ?? ctx.get('sessions')?.get(sessionId)
    if (session === undefined || session === null) {
      throw new RuleError('rules-panel/session-not-found', '找不到当前会话，请重新打开该会话。')
    }
    const working = ctx.get('workingDirectory')
    const projected = working?.get(session)
    const cwd = typeof projected === 'string' && projected.length > 0
      ? projected
      : session.header?.cwd
    if (typeof cwd !== 'string' || cwd.length === 0) {
      throw new RuleError('rules-panel/session-not-found', '当前会话尚未记录工作目录。')
    }
    return cwd
  }

  const handle = async (method, payload, signal, peer) => {
    // Only the local owner may read or write rule files. This is checked
    // independently of the Connection carrier policy (defence in depth).
    if (peer?.principal?.kind !== 'owner') {
      return failure('rules-panel/forbidden', '规则读写仅限本机所有者。')
    }
    try {
      signal?.throwIfAborted()
      const request = readPayload(payload)
      const sessionId = request.sessionId
      if (method === 'list') {
        const cwd = sessionDirectory(sessionId)
        return { ok: true, value: await listRules({ sessionId, cwd }) }
      }
      if (method === 'save') {
        const cwd = sessionDirectory(sessionId)
        const { path } = await saveRule({
          sessionId,
          cwd,
          scope: request.scope,
          path: request.path,
          content: request.content,
          revision: request.revision,
        })
        return { ok: true, value: { catalog: await listRules({ sessionId, cwd }), focusPath: path } }
      }
      if (method === 'create') {
        const cwd = sessionDirectory(sessionId)
        const { path } = await createRule({ sessionId, cwd, scope: request.scope, path: request.path })
        return { ok: true, value: { catalog: await listRules({ sessionId, cwd }), focusPath: path } }
      }
      if (method === 'delete') {
        const cwd = sessionDirectory(sessionId)
        const removed = await deleteRule({ sessionId, cwd, scope: request.scope, path: request.path, revision: request.revision })
        return { ok: true, value: { catalog: await listRules({ sessionId, cwd }), backup: removed.backup, path: removed.path } }
      }
      return failure('rules-panel/unsupported', '不支持的规则操作。')
    } catch (error) {
      if (error instanceof RuleError) return failure(error.code, error.message)
      if (signal?.aborted) throw error
      ctx.logger?.warn?.(`rules panel request failed: ${error instanceof Error ? error.message : String(error)}`)
      return failure('rules-panel/io', `规则文件操作失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  ctx.inject(['connection', 'webServer'], (scope) => {
    scope.connection.rpc.handle(CHANNEL, handle)
  })
}