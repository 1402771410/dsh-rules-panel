import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compareVersions, parseVersion, checkForUpdate, installUpdate, sha256Hex, normalizeInfo, sourceUrls, REPO } from '../update.js'
import { apply } from '../index.js'

/** Fake fetch keyed on "ref|path"; answers every mirror URL for that file. */
function fakeFetch(files) {
  return async (url) => {
    for (const [key, value] of Object.entries(files)) {
      const [ref, path] = key.split('|')
      if (sourceUrls(path, ref).includes(url)) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ content: Buffer.from(value).toString('base64'), encoding: 'base64', type: 'file' }),
          text: async () => value,
        }
      }
    }
    return { ok: false, status: 404, text: async () => 'not found', json: async () => ({ message: 'Not Found' }) }
  }
}

test('version comparison is numeric and rejects malformed input', () => {
  assert.deepEqual(parseVersion('v1.4.0'), [1, 4, 0])
  assert.equal(parseVersion('1.4'), null)
  assert.ok(compareVersions('1.4.0', '1.3.0') > 0)
  assert.ok(compareVersions('1.4.0', '1.10.0') < 0)
  assert.equal(compareVersions('1.4.0', '1.4.0'), 0)
  assert.throws(() => compareVersions('x', '1.4.0'), { code: 'rules-panel/update-invalid' })
})

test('sourceUrls offers raw, CDN and API mirrors all pinned to the ref', () => {
  const urls = sourceUrls('version.json', 'v1.4.1')
  assert.equal(urls.length, 3)
  assert.ok(urls[0].includes('api.github.com/repos/' + REPO + '/contents/version.json'))
  assert.ok(urls[0].includes('ref=v1.4.1'))
  assert.ok(urls[1].startsWith('https://raw.githubusercontent.com/' + REPO + '/v1.4.1/'))
  assert.ok(urls[2].startsWith('https://cdn.jsdelivr.net/gh/' + REPO + '@v1.4.1/'))
})

test('checkForUpdate reads version.json through the Contents API and compares with the local version', async () => {
  const info = { version: '1.5.0', tag: 'v1.5.0', released: '2026-12-20', notes: ['new'], files: ['x'], checksums: {} }
  const fetchImpl = fakeFetch({ 'main|version.json': JSON.stringify(info) })
  const result = await checkForUpdate({ current: '1.4.0', fetchImpl })
  assert.equal(result.hasUpdate, true)
  assert.equal(result.latest, '1.5.0')
  assert.deepEqual(result.notes, ['new'])
  const same = await checkForUpdate({ current: '1.5.0', fetchImpl })
  assert.equal(same.hasUpdate, false)
  assert.equal(result.page, 'https://github.com/' + REPO + '/releases')
})

test('checkForUpdate maps network errors and bad payloads to stable codes', async () => {
  await assert.rejects(checkForUpdate({ current: '1.4.0', fetchImpl: async () => { throw new Error('ECONNRESET') } }), { code: 'rules-panel/update-network' })
  await assert.rejects(checkForUpdate({ current: '1.4.0', fetchImpl: fakeFetch({ 'main|version.json': 'not json' }) }), { code: 'rules-panel/update-invalid' })
  await assert.rejects(checkForUpdate({ current: '1.4.0', fetchImpl: fakeFetch({ 'main|version.json': JSON.stringify({ version: '1.5.0', tag: '../evil' }) }) }), { code: 'rules-panel/update-invalid' })
  assert.throws(() => normalizeInfo({ version: '1.4.0', tag: '../evil' }), { code: 'rules-panel/update-invalid' })
})

test('installUpdate downloads pinned files from the tag, verifies checksums and writes atomically', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'dsh-rules-update-'))
  try {
    await writeFile(join(fixture, 'package.json'), JSON.stringify({ name: '@local/dsh-rules-panel', version: '1.4.0' }))
    await writeFile(join(fixture, 'client.js'), 'old client')
    const nextClient = '// new client 1.5.0\n'
    const nextPkg = JSON.stringify({ name: '@local/dsh-rules-panel', version: '1.5.0' })
    const info = {
      version: '1.5.0', tag: 'v1.5.0', released: '2026-12-20', notes: [],
      files: ['client.js', 'package.json'],
      checksums: { 'client.js': sha256Hex(Buffer.from(nextClient)), 'package.json': sha256Hex(Buffer.from(nextPkg)) },
    }
    const fetchImpl = fakeFetch({
      'main|version.json': JSON.stringify(info),
      'v1.5.0|client.js': nextClient,
      'v1.5.0|package.json': nextPkg,
    })
    const result = await installUpdate({ expectedVersion: '1.5.0', baseDir: fixture, fetchImpl })
    assert.equal(result.previous, '1.4.0')
    assert.equal(result.version, '1.5.0')
    assert.equal(await readFile(join(fixture, 'client.js'), 'utf8'), nextClient)
    assert.equal(JSON.parse(await readFile(join(fixture, 'package.json'), 'utf8')).version, '1.5.0')
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('installUpdate refuses a tampered checksum or a changed published version and leaves files alone', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'dsh-rules-update-'))
  try {
    await writeFile(join(fixture, 'package.json'), JSON.stringify({ version: '1.4.0' }))
    await writeFile(join(fixture, 'client.js'), 'old client')
    const info = { version: '1.5.0', tag: 'v1.5.0', released: '', notes: [], files: ['client.js', 'package.json'], checksums: { 'client.js': '0'.repeat(64), 'package.json': '1'.repeat(64) } }
    const fetchImpl = fakeFetch({ 'main|version.json': JSON.stringify(info), 'v1.5.0|client.js': 'tampered', 'v1.5.0|package.json': '{}' })
    await assert.rejects(installUpdate({ expectedVersion: '1.5.0', baseDir: fixture, fetchImpl }), { code: 'rules-panel/update-checksum' })
    assert.equal(await readFile(join(fixture, 'client.js'), 'utf8'), 'old client')
    await assert.rejects(installUpdate({ expectedVersion: '1.6.0', baseDir: fixture, fetchImpl }), { code: 'rules-panel/update-version-changed' })
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('update RPC requires the owner principal; version method reports the local version', async () => {
  let registered
  apply({
    get() { return undefined },
    inject(names, callback) { callback({ connection: { rpc: { handle(channel, fn) { registered = { channel, fn }; return Promise.resolve() } } } }) },
  })
  const signal = new AbortController().signal
  const denied = await registered.fn('update-check', {}, signal, { principal: { kind: 'guest' } })
  assert.equal(denied.ok, false)
  assert.equal(denied.error.code, 'rules-panel/forbidden')
  const version = await registered.fn('version', {}, signal, { principal: { kind: 'owner' } })
  assert.equal(version.ok, true)
  assert.match(version.value.version, /^\d+\.\d+\.\d+$/)
})
