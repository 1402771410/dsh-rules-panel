/**
 * Version metadata and self-update for the Rules panel.
 *
 * The released version lives inside the GitHub repository:
 *   version.json  -> { version, tag, released, notes[], files[], checksums{} }
 *   CHANGELOG.md  -> human readable history
 *
 * Checking reads version.json from the repository's default branch. Installing
 * pins every download to the release tag, verifies the SHA-256 of each file
 * against version.json, and only then replaces the local copies atomically.
 * Nothing is executed from the network: the allow-list below is the complete
 * set of files an update may touch.
 */
import { createHash } from 'node:crypto'
import { readFile, lstat, mkdir, open, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, sep } from 'node:path'
import { RuleError } from './rules.js'

export const REPO = '1402771410/dsh-rules-panel'
export const BRANCH = 'main'
export const RAW_BASE = 'https://raw.githubusercontent.com/' + REPO
export const RELEASE_PAGE = 'https://github.com/' + REPO + '/releases'
export const VERSION_FILE = 'version.json'
export const CHECKSUM_FILE = 'CHANGELOG.md'

/** Every path an update is allowed to write, relative to the plugin directory. */
export const ALLOWED_FILES = new Set([
  'client.js',
  'index.js',
  'rules.js',
  'update.js',
  'package.json',
  'cordis.patch.yml',
  'locale/zh.json',
  'locale/en.json',
  'icon.svg',
  'README.md',
  'LICENSE',
  'CHANGELOG.md',
  'version.json',
])

const HEX64 = /^[a-f0-9]{64}$/
const VERSION = /^(\d+)\.(\d+)\.(\d+)$/
const TAG = /^v\d+\.\d+\.\d+$/

export function parseVersion(value) {
  const match = typeof value === 'string' ? VERSION.exec(value.trim().replace(/^v/, '')) : null
  if (match === null) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

/** Compare dotted numeric versions; returns negative, zero or positive. */
export function compareVersions(a, b) {
  const left = parseVersion(a)
  const right = parseVersion(b)
  if (left === null || right === null) throw new RuleError('rules-panel/update-invalid', '版本号格式无效：' + String(left === null ? a : b))
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] - right[i]
  }
  return 0
}

export function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

function rawUrl(ref, path) {
  return RAW_BASE + '/' + ref + '/' + path
}

async function fetchOrThrow(fetchImpl, url, kind) {
  let response
  try {
    response = await fetchImpl(url, { cache: 'no-store', headers: { 'User-Agent': 'dsh-rules-panel-update' } })
  } catch (error) {
    throw new RuleError('rules-panel/update-network', kind + '失败：' + (error instanceof Error ? error.message : String(error)))
  }
  if (!response || !response.ok) {
    throw new RuleError('rules-panel/update-network', kind + '失败：' + url + ' 返回 ' + (response ? response.status : '无响应'))
  }
  return response
}

/** Validate the repository's version metadata; throws update-invalid on anything unexpected. */
export function normalizeInfo(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new RuleError('rules-panel/update-invalid', '版本信息不是对象。')
  if (typeof raw.version !== 'string' || parseVersion(raw.version) === null) throw new RuleError('rules-panel/update-invalid', '版本信息缺少有效的 version。')
  if (typeof raw.tag !== 'string' || !TAG.test(raw.tag)) throw new RuleError('rules-panel/update-invalid', '版本信息缺少有效的 tag。')
  const notes = Array.isArray(raw.notes) ? raw.notes.filter(item => typeof item === 'string') : []
  const files = Array.isArray(raw.files) ? raw.files.filter(item => typeof item === 'string') : []
  const checksums = raw.checksums !== null && typeof raw.checksums === 'object' && !Array.isArray(raw.checksums) ? raw.checksums : {}
  return {
    version: raw.version,
    tag: raw.tag,
    released: typeof raw.released === 'string' ? raw.released : '',
    notes,
    files,
    checksums,
  }
}

/**
 * Read version.json from the repository and compare it with the local version.
 * Network and parsing failures surface as RuleError with stable codes.
 */
export async function checkForUpdate({ current, fetchImpl = fetch, rawBase = RAW_BASE } = {}) {
  if (typeof current !== 'string' || parseVersion(current) === null) throw new RuleError('rules-panel/update-invalid', '本机版本号无效。')
  const response = await fetchOrThrow(fetchImpl, rawBase + '/' + BRANCH + '/' + VERSION_FILE, '检查更新')
  let raw
  try {
    raw = JSON.parse(await response.text())
  } catch {
    throw new RuleError('rules-panel/update-invalid', 'version.json 不是有效的 JSON。')
  }
  const info = normalizeInfo(raw)
  return {
    current,
    latest: info.version,
    hasUpdate: compareVersions(info.version, current) > 0,
    released: info.released,
    notes: info.notes,
    tag: info.tag,
    page: RELEASE_PAGE,
  }
}

async function atomicWrite(path, buffer, mode) {
  const temp = path + '.' + Math.random().toString(16).slice(2, 10) + '.update.tmp'
  let handle
  try {
    handle = await open(temp, 'wx', mode === undefined ? 0o644 : mode)
    await handle.writeFile(buffer)
    await handle.close()
    handle = undefined
    await rename(temp, path)
  } catch (error) {
    if (handle !== undefined) await handle.close().catch(() => undefined)
    await rm(temp, { force: true }).catch(() => undefined)
    throw error
  }
}

/**
 * Download, verify and install the published version.
 * expectedVersion must equal the newest version the caller was shown, so a
 * release pushed between "check" and "install" cannot be applied silently.
 */
export async function installUpdate({ expectedVersion, baseDir, fetchImpl = fetch, rawBase = RAW_BASE }) {
  if (parseVersion(expectedVersion) === null) throw new RuleError('rules-panel/bad-request', '缺少要安装的版本号。')
  const current = JSON.parse(await readFile(join(baseDir, 'package.json'), 'utf8')).version
  const response = await fetchOrThrow(fetchImpl, rawBase + '/' + BRANCH + '/' + VERSION_FILE, '检查更新')
  let info
  try {
    info = normalizeInfo(JSON.parse(await response.text()))
  } catch (error) {
    if (error instanceof RuleError) throw error
    throw new RuleError('rules-panel/update-invalid', 'version.json 不是有效的 JSON。')
  }
  if (info.version !== expectedVersion) {
    throw new RuleError('rules-panel/update-version-changed', '远端版本已变为 v' + info.version + '，请重新检查更新。')
  }
  if (compareVersions(info.version, current) <= 0) {
    throw new RuleError('rules-panel/update-up-to-date', '当前已经是 v' + current + '。')
  }
  if (!info.files.includes('package.json') || !info.files.includes('client.js')) {
    throw new RuleError('rules-panel/update-invalid', '版本信息没有列出必需的文件。')
  }
  const downloads = []
  for (const file of info.files) {
    if (!ALLOWED_FILES.has(file) || file.split('/').includes('..')) {
      throw new RuleError('rules-panel/update-invalid', '版本信息包含不允许更新的路径：' + file)
    }
    const wanted = info.checksums[file]
    if (typeof wanted !== 'string' || !HEX64.test(wanted)) {
      throw new RuleError('rules-panel/update-invalid', '缺少 ' + file + ' 的校验值。')
    }
    const fileResponse = await fetchOrThrow(fetchImpl, rawBase + '/' + info.tag + '/' + file, '下载 ' + file)
    const buffer = Buffer.from(await fileResponse.arrayBuffer())
    if (sha256Hex(buffer) !== wanted) {
      throw new RuleError('rules-panel/update-checksum', file + ' 校验失败，更新已取消。')
    }
    downloads.push({ file, buffer })
  }
  const manifest = downloads.find(entry => entry.file === 'package.json')
  let remotePackage = null
  try {
    remotePackage = JSON.parse(manifest.buffer.toString('utf8'))
  } catch {
    throw new RuleError('rules-panel/update-invalid', '下载的 package.json 无法解析。')
  }
  if (remotePackage.version !== info.version) {
    throw new RuleError('rules-panel/update-checksum', 'package.json 的版本与 version.json 不一致，更新已取消。')
  }

  // Keep the old bytes so a failed write can be rolled back in-process.
  const originals = []
  for (const entry of downloads) {
    const target = join(baseDir, ...entry.file.split('/'))
    let previous = null
    try {
      previous = await readFile(target)
    } catch (error) {
      if (error.code !== 'ENOENT') throw new RuleError('rules-panel/update-io', '无法读取旧文件 ' + entry.file + '：' + error.message)
    }
    originals.push({ target, file: entry.file, previous, buffer: entry.buffer })
  }
  const written = []
  try {
    for (const item of originals) {
      let mode = 0o644
      try {
        const info2 = await lstat(item.target)
        mode = info2.mode & 0o777
      } catch {}
      await mkdir(dirname(item.target), { recursive: true })
      await atomicWrite(item.target, item.buffer, mode)
      written.push(item)
    }
  } catch (error) {
    for (const item of written.reverse()) {
      try {
        if (item.previous === null) await rm(item.target, { force: true })
        else await writeFile(item.target, item.previous)
      } catch {}
    }
    throw new RuleError('rules-panel/update-io', '写入更新失败，已回滚：' + (error instanceof Error ? error.message : String(error)))
  }
  return { version: info.version, previous: current, updated: downloads.map(entry => entry.file), restartRequired: true }
}
