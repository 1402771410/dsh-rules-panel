import { readFileSync, readdirSync, statSync } from 'node:fs'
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

if (!TOKEN && !DRY) {
  console.error('missing token: pass --token=ghp_xxx or set GITHUB_TOKEN')
  process.exit(2)
}

const files = walk(ROOT)
const listing = files.map(f => ({ abs: f, path: relative(ROOT, f).split(sep).join('/') }))
console.log('files: ' + listing.length)
for (const f of listing) console.log('  ' + f.path + '  ' + statSync(f.abs).size)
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
  message: parentSha
    ? 'chore: point package metadata and clone URL at 1402771410/dsh-rules-panel; fix publish tree paths'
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