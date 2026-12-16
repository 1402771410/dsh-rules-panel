import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const args = Object.fromEntries(process.argv.slice(2).map(a => {
  const [k, v] = a.replace(/^--/, '').split('=')
  return [k, v ?? true]
}))
const TOKEN = args.token || process.env.GITHUB_TOKEN || ''
const REPO = args.repo || 'dsh-rules-panel'
const ROOT = args.root || process.cwd()
const DRY = Boolean(args['dry-run'])
const API = 'https://api.github.com'

const SKIP_DIRS = new Set(['node_modules', '.git', '.src', '_v12'])
const SKIP_FILE = /(\.bak$|\.deleted-|^\.DS_Store$)/

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) walk(full, out)
    else if (!SKIP_FILE.test(entry)) out.push(full)
  }
  return out
}

async function call(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + TOKEN,
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      'User-Agent': 'dsh-rules-panel-publish',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!res.ok) {
    const err = new Error(method + ' ' + path + ' -> ' + res.status + ' ' + (data?.message || text).slice(0, 200))
    err.status = res.status
    err.data = data
    throw err
  }
  return data
}

/** GitHub requires a JSON body on every POST/PATCH, including tag creation; GET must have none. */
async function callAny(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + TOKEN,
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      'User-Agent': 'dsh-rules-panel-publish',
    },
    body: method === 'GET' ? undefined : JSON.stringify(body === undefined ? {} : body),
  })
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!res.ok) {
    const err = new Error(method + ' ' + path + ' -> ' + res.status + ' ' + (data?.message || text).slice(0, 200))
    err.status = res.status
    throw err
  }
  return data
}

if (!TOKEN && !DRY) {
  console.error('missing token: pass --token=ghp_xxx or set GITHUB_TOKEN')
  process.exit(2)
}

const files = walk(ROOT)
const listing = files.map(f => ({ abs: f, path: relative(ROOT, f).split(sep).join('/') }))

// version.json carries the checksums of the shipped files. Fill them in from the
// working tree before publishing so the pushed manifest matches the pushed bytes.
const VERSION_FILE = join(ROOT, 'version.json')
const manifest = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const releaseTag = 'v' + manifest.version
const releaseTitle = 'dsh-rules-panel ' + manifest.version
const sha256 = buffer => createHash('sha256').update(buffer).digest('hex')
let versionInfo = null
try { versionInfo = JSON.parse(readFileSync(VERSION_FILE, 'utf8')) } catch { versionInfo = null }
if (versionInfo !== null && Array.isArray(versionInfo.files)) {
  const packageVersion = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version
  if (versionInfo.version !== packageVersion) {
    console.error('version.json ' + versionInfo.version + ' != package.json ' + packageVersion)
    process.exit(3)
  }
  versionInfo.tag = 'v' + versionInfo.version
  // Keep the client's baked-in version badge in sync before hashing client.js.
  const clientPath = join(ROOT, 'client.js')
  const clientSource = readFileSync(clientPath, 'utf8')
  const baked = clientSource.replace(/const BUILTIN_VERSION = '[^']*'/, "const BUILTIN_VERSION = '" + versionInfo.version + "'")
  if (baked !== clientSource) {
    writeFileSync(clientPath, baked, 'utf8')
    console.log('client.js BUILTIN_VERSION set to ' + versionInfo.version)
  }
  versionInfo.checksums = {}
  for (const file of versionInfo.files) {
    const abs = join(ROOT, file)
    versionInfo.checksums[file] = sha256(readFileSync(abs))
  }
  const serialized = JSON.stringify(versionInfo, null, 2) + '\n'
  const current = readFileSync(VERSION_FILE, 'utf8')
  if (current !== serialized) console.log('version.json checksums refreshed for ' + versionInfo.version)
  else console.log('version.json checksums already current for ' + versionInfo.version)
  listing.find(f => f.path === 'version.json').abs = VERSION_FILE
}
console.log('files: ' + listing.length)
for (const f of listing) console.log('  ' + f.path + '  ' + statSync(f.abs).size)
if (versionInfo !== null && Array.isArray(versionInfo.files)) writeFileSync(VERSION_FILE, JSON.stringify(versionInfo, null, 2) + '\n', 'utf8')
if (DRY) process.exit(0)

const me = await call('GET', '/user')
const OWNER = args.owner || me.login
console.log('owner: ' + OWNER)

let repo = null
try {
  repo = await call('GET', '/repos/' + OWNER + '/' + REPO)
  console.log('repo exists: ' + repo.html_url)
} catch (err) {
  if (err.status !== 404) throw err
  repo = await call('POST', '/user/repos', {
    name: REPO,
    description: 'DSH conversation tab that reads, edits and previews the global and project AGENTS.md / CLAUDE.md rule chain.',
    homepage: '',
    private: false,
    has_issues: true,
    has_wiki: false,
    has_projects: false,
    auto_init: false,
    license_template: 'mit',
  })
  console.log('repo created: ' + repo.html_url)
}

const blobs = []
if (versionInfo !== null && Array.isArray(versionInfo.files)) {
  writeFileSync(VERSION_FILE, JSON.stringify(versionInfo, null, 2) + '\n', 'utf8')
}
for (const f of listing) {
  const content = readFileSync(f.abs).toString('base64')
  const blob = await call('POST', '/repos/' + OWNER + '/' + REPO + '/git/blobs', { content, encoding: 'base64' })
  blobs.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha })
  console.log('blob ' + f.path)
}

let parentSha = null
try {
  const ref = await call('GET', '/repos/' + OWNER + '/' + REPO + '/git/ref/heads/main')
  parentSha = ref?.object?.sha || null
  console.log('existing ref: ' + parentSha)
} catch (err) {
  if (err.status !== 404 && err.status !== 409) throw err
  console.log('no existing ref (fresh repo)')
}

const tree = await call('POST', '/repos/' + OWNER + '/' + REPO + '/git/trees', { tree: blobs })
const commit = await call('POST', '/repos/' + OWNER + '/' + REPO + '/git/commits', {
  message: args.message
    ? String(args.message)
    : parentSha
      ? 'chore: refresh published files'
      : 'dsh-rules-panel 1.3.0: rules tab with markdown symbol bar, section folding and outline jump',
  tree: tree.sha,
  parents: parentSha ? [parentSha] : [],
})
try {
  await call('POST', '/repos/' + OWNER + '/' + REPO + '/git/refs', { ref: 'refs/heads/main', sha: commit.sha })
} catch (err) {
  if (err.status !== 422) throw err
  await call('PATCH', '/repos/' + OWNER + '/' + REPO + '/git/refs/heads/main', { sha: commit.sha, force: parentSha ? false : true })
}
console.log('pushed commit ' + commit.sha)
console.log('https://github.com/' + OWNER + '/' + REPO)

// Tag the release so installs pinned to v<version> resolve to this exact tree.
if (versionInfo !== null && typeof versionInfo.tag === 'string') {
  const tag = versionInfo.tag
  try {
    await callAny('GET', '/repos/' + OWNER + '/' + REPO + '/git/ref/tags/' + tag)
    console.log('tag exists: ' + tag)
  } catch (err) {
    if (err.status !== 404) throw err
    await callAny('POST', '/repos/' + OWNER + '/' + REPO + '/git/refs', { ref: 'refs/tags/' + tag, sha: commit.sha })
    console.log('tag created: ' + tag)
  }
  const notes = Array.isArray(versionInfo.notes) ? versionInfo.notes : []
  try {
    await callAny('POST', '/repos/' + OWNER + '/' + REPO + '/releases', {
      tag_name: tag,
      name: releaseTitle,
      body: notes.map(line => '- ' + line).join('\n'),
      draft: false,
      prerelease: false,
    })
    console.log('release published: ' + releaseTitle)
  } catch (err) {
    if (err.status !== 422) throw err
    console.log('release already exists for ' + tag)
  }
}