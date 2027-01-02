// sync-shared.mjs <Kettu checkout> [ref] : copies what the app uses of the desktop's shared code into shared/.
//
// The phone speaks the same protocol as the desktop and keeps a thread the same way, so it runs the
// desktop's own code for both. Only files that the app reaches by an import are copied. Never edit
// shared/: change it in KettuAI/Kettu, then run this again.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { build } from 'vite'

const [checkout, ref = 'origin/dev'] = process.argv.slice(2)
if (!checkout) throw new Error('Say where KettuAI/Kettu is checked out')
const root = path.resolve(import.meta.dirname, '..')
const git = (...args) =>
  execFileSync('git', ['-C', checkout, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 })
const commit = git('rev-parse', `${ref}^{commit}`).trim()
const known = new Set(
  git(
    'ls-tree',
    '-r',
    '--name-only',
    commit,
    'src/shared',
    'src/renderer/src/features/session',
    'src/renderer/src/features/bots',
  ).split('\n'),
)

/** Where a few readers of the desktop's own pages go: they work on plain data and draw nothing. */
const MARKDOWN = 'src/renderer/src/features/session/markdown/',
  CARDS = 'src/renderer/src/features/session/reply-cards/'
const pages = {
  'reply/maths': MARKDOWN + 'maths.ts',
  'reply/code-fence': MARKDOWN + 'code-fence.ts',
  'reply/readers': CARDS + 'readers.ts',
  'reply/read-fields': CARDS + 'read-fields.ts',
  'reply/series': CARDS + 'series.ts',
  'bot-figures': 'src/renderer/src/features/bots/bot-figures.ts',
}
/** What runs inside an artifact's page, each built into one text: the app puts it into the page itself. */
const scripts = {
  'page/runtime': ['src/shared/artifact-runtime/runtime.ts', '__kettuRuntime'],
  'page/files': ['src/renderer/src/web/sandbox-shim.ts', '__kettuSandboxShim'],
}
const built = new Set()
const home = new Map(Object.entries(pages).map(([to, from]) => [from, to + '.ts']))
const placeOf = (file) => home.get(file) ?? file.replace(/^src\/shared\//, '')

const IMPORT = /((?:import|export)\b[^'"`;]*?\bfrom\s*|import\s*\(\s*|import\s+)(['"])([^'"]+)\2/g
const find = (base) =>
  ['', '.ts', '.tsx', '/index.ts', '.json'].map((end) => base + end).find((f) => known.has(f))
const resolve = (from, name) =>
  name.startsWith('@shared/')
    ? find('src/shared/' + name.slice(8))
    : name.startsWith('.')
      ? find(path.posix.join(path.posix.dirname(from), name))
      : undefined

const queue = []
const ask = (name, by) => {
  if (scripts[name]) return built.add(name)
  const file = pages[name] ?? find('src/shared/' + name)
  if (!file)
    throw new Error(
      `${by} imports @shared/${name}, which Kettu does not have at ${commit.slice(0, 9)}`,
    )
  queue.push(file)
}
const own = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) own(file)
    else if (/\.tsx?$/.test(file))
      for (const m of fs.readFileSync(file, 'utf8').matchAll(IMPORT))
        if (m[3].startsWith('@shared/')) ask(m[3].slice(8), path.relative(root, file))
  }
}
own(path.join(root, 'src'))
if (fs.existsSync(path.join(root, 'tests'))) own(path.join(root, 'tests'))

const taken = new Map()
while (queue.length) {
  const file = queue.pop()
  if (taken.has(file)) continue
  const text = git('show', `${commit}:${file}`).replace(
    'virtual:kettu-page-runtime',
    '@shared/page/runtime',
  )
  if (text.includes('@shared/page/runtime')) built.add('page/runtime')
  // A page's reader moves, so what it asks for by a relative path is named from here.
  taken.set(
    file,
    text.replace(IMPORT, (whole, before, quote, name) => {
      const target = resolve(file, name)
      if (!target) return whole
      queue.push(target)
      return home.has(file) || home.has(target)
        ? `${before}${quote}@shared/${placeOf(target).replace(/\.tsx?$/, '')}${quote}`
        : whole
    }),
  )
}
fs.rmSync(path.join(root, 'shared'), { recursive: true, force: true })
for (const [file, text] of taken) {
  const to = path.join(root, 'shared', placeOf(file))
  fs.mkdirSync(path.dirname(to), { recursive: true })
  // Kettu checks these against Node and the browser, which the app's own check knows nothing of.
  fs.writeFileSync(to, /\.tsx?$/.test(file) ? '// @ts-nocheck\n' + text : text)
}
if (built.size) {
  const from = fs.mkdtempSync(path.join(os.tmpdir(), 'kettu-page-'))
  const files = ['src/shared', 'src/renderer/src/web/sandbox-shim.ts']
  const tar = execFileSync('git', ['-C', checkout, 'archive', commit, ...files], {
    maxBuffer: 1 << 28,
  })
  execFileSync('tar', ['-x', '-C', from], { input: tar })
  fs.symlinkSync(path.resolve(checkout, 'node_modules'), path.join(from, 'node_modules'))
  for (const name of built) {
    const [file, global] = scripts[name]
    const made = await build({
      configFile: false,
      root: from,
      logLevel: 'warn',
      publicDir: false,
      // The page is no frame here, so the app stands in for the window around it.
      define: { 'window.parent': 'window.__kettuParent' },
      build: {
        write: false,
        minify: true,
        // A phone with Android 8 may have a web view from 2017.
        target: 'es2017',
        lib: { entry: path.join(from, file), formats: ['iife'], name: global },
      },
    })
    const { code } = [made].flat()[0].output[0]
    if (/<\/script/i.test(code)) throw new Error(`${name} holds "</script"`)
    const to = path.join(root, 'shared', name + '.ts')
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.writeFileSync(to, `// Built from ${file}.\nexport default ${JSON.stringify(code)}\n`)
  }
  fs.rmSync(from, { recursive: true })
}
fs.writeFileSync(
  path.join(root, 'shared/SOURCE.json'),
  JSON.stringify(
    { repository: 'https://github.com/KettuAI/Kettu', commit, files: taken.size },
    null,
    2,
  ) + '\n',
)
console.log(`${taken.size} files of ${commit.slice(0, 9)}`)
