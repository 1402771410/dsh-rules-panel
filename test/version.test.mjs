import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)

test('version.json and package.json agree and every update file has a checksum', async () => {
  const pkg = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
  const info = JSON.parse(await readFile(new URL('version.json', root), 'utf8'))
  assert.equal(info.version, pkg.version)
  assert.equal(info.tag, 'v' + pkg.version)
  assert.ok(Array.isArray(info.files) && info.files.length > 0)
  assert.ok(info.files.includes('client.js') && info.files.includes('package.json'))
  for (const file of info.files) {
    assert.equal(typeof info.checksums[file], 'string', 'missing checksum for ' + file)
    assert.match(info.checksums[file], /^[a-f0-9]{64}$/)
  }
  const changelog = await readFile(new URL('CHANGELOG.md', root), 'utf8')
  assert.ok(changelog.includes('## ' + pkg.version), 'CHANGELOG has a section for the current version')
})
