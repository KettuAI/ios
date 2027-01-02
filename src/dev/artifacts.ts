import type { CommentThread } from '@shared/artifact-comments'
import type { ArtifactContent, ArtifactSummary } from '@shared/artifacts'
import type { ArtifactTypeName } from '@shared/artifact-types'
import type { SharingStatus } from '@shared/sharing'
import { onReadEvent } from '@/core/net/ask'

const DAY = 86_400_000
const ago = (minutes: number) => Date.now() - minutes * 60_000
const emit = (hostId: string, event: object) =>
  void setTimeout(() => onReadEvent(hostId, event as never), 0)

const style = `
:root{color-scheme:light dark;--ink:#1f1f1f;--ink2:#5c5c5c;--sub:#f4f4f5;--on:#3c85e9}
@media(prefers-color-scheme:dark){:root{--ink:#e9e9ea;--ink2:#ababad;--sub:#222225;background:#141416}}
*{box-sizing:border-box;margin:0}body{padding:20px 22px 110px;color:var(--ink);font:16px/25px -apple-system,system-ui,sans-serif}
small{color:var(--ink2);font-size:14px}h1{font-size:27px;line-height:36px;margin:4px 0 16px}
h2{font-size:15px;line-height:21px;margin:24px 0 12px}
.facts{display:grid;grid-template-columns:repeat(3,1fr);gap:9px}.facts div{background:var(--sub);border-radius:16px;padding:12px 14px}
.facts b{display:block;font-size:22px;line-height:28px}
.days{display:flex;gap:9px;align-items:flex-end;height:122px}.days i{flex:1;border-radius:9px;background:color-mix(in srgb,var(--on) 30%,transparent)}
.days i:last-child{background:var(--on)}
.habit{display:flex;align-items:center;gap:12px;height:34px;font-size:15px}.habit span{width:44px}.habit u{flex:1;height:8px;border-radius:4px;background:var(--sub);overflow:hidden}
.habit u:before{content:"";display:block;height:8px;border-radius:4px;width:var(--w);background:var(--c)}p{margin-top:18px;color:var(--ink2)}`
const report = `<!doctype html>
<html><head><meta charset="utf-8"><link rel="stylesheet" href="style.css"></head><body>
<small>Week 51, December 15 to 21</small>
<h1>A good week,<br>running caught up</h1>
<div class="facts"><div><b>86%</b><small>Done</small></div><div><b>23</b><small>Best streak</small></div><div><b id="n">…</b><small>Habits</small></div></div>
<h2>How much each day</h2><div class="days"></div>
<h2>Each habit</h2><div id="habits"></div>
<p>No runs on Wednesday and Thursday, it rained. Two at the weekend kept the streak. <a href="https://example.com">How it is counted</a></p>
<script src="draw.js"></script></body></html>`
const draw = `
document.querySelector('.days').innerHTML=[50,70,61,89,79,97,97].map(h=>'<i style="height:'+h+'%"></i>').join('')
fetch('habits.json').then(r=>r.json()).then(all=>{document.getElementById('n').textContent=all.length
document.getElementById('habits').innerHTML=all.slice(0,3).map(([name,share,color])=>'<div class="habit"><span>'+name+'</span><u style="--w:'+share+'%;--c:'+color+'"></u><small>'+share+'%</small></div>').join('')})`
const habits = JSON.stringify([
  ['Water', 100, '#3c85e9'],
  ['Read', 86, '#8b5cf6'],
  ['Run', 71, '#f2581b'],
  ['Sleep', 64, '#22a06b'],
  ['Notes', 58, '#0f9fb5'],
])
const frame = (columns: number, count: number) => `<!doctype html><style>
*{box-sizing:border-box;margin:0}body{padding:44px 22px;background:#fff}b,s{display:block;height:16px;width:120px;border-radius:8px;background:#1f1f1f}
s{height:9px;width:180px;margin:12px 0 26px;background:#ebebed}section{display:grid;grid-template-columns:repeat(${columns},1fr);gap:9px}i{aspect-ratio:1;border-radius:12px;background:#8b5cf6}</style>
<b></b><s></s><section>${Array.from({ length: count }, (_, i) => `<i style="opacity:${[0.1, 0.8, 0.5, 0.2, 0.9][(i * 3 + ((i / columns) | 0)) % 5]}"></i>`).join('')}</section>`
const page = (id: string, name: string, x: number) => ({
  id,
  canvas: 'c1',
  name,
  file: `${id}.html`,
  x,
  y: 0,
  width: 390,
  height: 720,
  locked: false,
})
const canvas = JSON.stringify({
  format: 1,
  canvases: [{ id: 'c1', name: 'Grid' }],
  pages: [
    page('home', 'Home', 0),
    page('week', 'A week', 440),
    page('month', 'A month', 880),
    page('empty', 'Nothing yet', 1320),
  ],
  notes: [],
})
const text = `# Ways to sync

Every check-in goes straight to the server now, so one made offline is lost. There are three ways to change that.

## Recommended: write on the phone first

A check-in is kept on the phone and merged by its time once there is a network. Conflicts are rare; **both are kept** when one comes up.

| | Works offline | Work |
| --- | --- | --- |
| On the phone first | Yes | 2 days |
| Try again in turn | Writing only | 1 day |
| Live | Yes | 1 week |

![How a check-in travels](images/way.svg)

\`\`\`ts
await outbox.add(checkIn)
if (online()) await outbox.flush()
\`\`\`

## What stays

- The database stays as it is
- Older versions of the app go on working
`
const way = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="200"><rect width="640" height="200" rx="16" fill="#e7f0fd"/><g fill="#3c85e9" font-family="sans-serif" font-size="22"><rect x="40" y="70" width="140" height="60" rx="14"/><rect x="250" y="70" width="140" height="60" rx="14"/><rect x="460" y="70" width="140" height="60" rx="14"/><path d="M185 98h55v4h-55zM395 98h55v4h-55z"/><g fill="#fff" text-anchor="middle"><text x="110" y="108">Phone</text><text x="320" y="108">Outbox</text><text x="530" y="108">Server</text></g></g></svg>`
const deck = JSON.stringify({
  title: 'What is new in 0.3',
  theme: 'light',
  slides: [
    { layout: 'title', title: 'Check in faster, also offline', subtitle: 'habit-tracker 0.3' },
    {
      layout: 'stats',
      title: 'From 1.9 to 0.18 seconds',
      stats: [
        { value: '10×', label: 'faster to open' },
        { value: '0', label: 'check-ins lost' },
        { value: '42', label: 'fixes' },
      ],
    },
    {
      layout: 'bullets',
      title: 'Kept on the phone first',
      bullets: [
        'A check-in counts at once',
        { text: 'Merged by its time', bullets: ['Both are kept in a conflict'] },
        'Nothing to set up',
      ],
    },
    {
      layout: 'table',
      title: 'Where it works',
      columns: ['', 'Before', 'Now'],
      rows: [
        ['Offline', 'No', 'Yes'],
        ['On a plane', 'No', 'Yes'],
        ['In another time zone', 'Sometimes', 'Yes'],
      ],
    },
    { layout: 'quote', quote: 'I stopped thinking about it.', attribution: 'Lena, 412 days' },
  ],
})
const book = () => {
  const cells: Record<string, unknown> = {}
  ;['Day', 'Water', 'Read', 'Run', 'Done', 'Note'].forEach(
    (name, i) => (cells[`${'ABCDEF'[i]}1`] = { v: name, s: 'head' }),
  )
  for (let day = 1; day <= 31; day++) {
    const did = [true, day % 5 !== 0, day % 3 !== 2]
    cells[`A${day + 1}`] = `12-${String(day).padStart(2, '0')}`
    did.forEach((yes, i) => yes && (cells[`${'BCD'[i]}${day + 1}`] = { v: '✓', s: 'yes' }))
    cells[`E${day + 1}`] = {
      f: `=AVERAGE(B${day + 1}:D${day + 1})`,
      v: did.filter(Boolean).length / 3,
      s: { format: '0%' },
    }
  }
  cells.F5 = 'Rain'
  cells.F11 = 'Away'
  return JSON.stringify({
    styles: {
      head: { bold: true },
      yes: { color: '#13693b', align: 'center' },
    },
    sheets: [
      {
        name: 'Every day',
        cells,
        columns: { A: 78, B: 62, C: 62, D: 62, E: 80, F: 120 },
        freeze: { rows: 1 },
      },
      {
        name: 'Costs',
        cells: {
          A1: { v: 'December', s: { bold: true, fill: '#e7f0fd', size: 14 } },
          A2: 'Server',
          B2: { v: 1250.5, s: { format: '$#,##0.00' } },
          A3: 'Mail',
          B3: { v: -12, s: { format: '$#,##0.00;($#,##0.00)' } },
        },
        merges: ['A1:C1'],
      },
    ],
  })
}
const node = (id: string, shape: string, words: string, color?: string) => ({
  id,
  shape,
  text: words,
  color,
})
const diagram = JSON.stringify({
  pages: [
    {
      id: 'sync',
      name: 'Sync',
      direction: 'down',
      nodes: [
        node('tap', 'start-end', 'Check in', 'blue'),
        node('box', 'data', 'Outbox'),
        node('net', 'decision', 'Online?', 'amber'),
        node('server', 'step', 'Server', 'green'),
      ],
      edges: [
        { from: 'tap', to: 'box' },
        { from: 'box', to: 'net' },
        { from: 'net', to: 'server', text: 'Yes' },
        { from: 'net', to: 'box', text: 'Later', dashed: true },
      ],
    },
  ],
})

const made: Record<string, { type?: ArtifactTypeName; files: Record<string, string> }> = {
  report: {
    files: {
      'index.html': report,
      'style.css': style,
      'draw.js': draw,
      'habits.json': habits,
    },
  },
  grid: {
    files: {
      'canvas.json': canvas,
      'home.html': frame(5, 35),
      'week.html': frame(7, 7),
      'month.html': frame(7, 31),
      'empty.html': frame(5, 0),
    },
  },
  ways: { type: 'document', files: { 'document.md': text, 'images/way.svg': way } },
  deck: { type: 'slides', files: { 'slides.json': deck } },
  book: { type: 'sheet', files: { 'workbook.json': book() } },
  flow: { type: 'diagram', files: { 'diagram.json': diagram } },
  landing: {
    files: { 'index.html': report, 'style.css': style, 'draw.js': draw, 'habits.json': habits },
  },
  old: { files: { 'index.html': report } },
  notes: { type: 'document', files: { 'document.md': '# Notes\n\nNothing more.' } },
}
const summary = (
  id: string,
  title: string,
  minutes: number,
  more: Partial<ArtifactSummary> = {},
): ArtifactSummary => ({
  id,
  title,
  project: '/work/habit-tracker',
  scratch: false,
  sessionId: 'midnight',
  version: 4,
  pages: 1,
  canvas: false,
  files: Object.keys(made[id]!.files).length,
  size: 20_000,
  createdAt: ago(minutes) - 2 * DAY,
  updatedAt: ago(minutes),
  deletedAt: null,
  editing: [],
  type: made[id]!.type ?? null,
  ...more,
})
let all: ArtifactSummary[] = [
  summary('report', 'Week 51 report', 12),
  summary('grid', 'Grid design', 30, { canvas: true, pages: 4, version: 7, editing: ['json'] }),
  summary('ways', 'Ways to sync', 1500, { version: 2 }),
  summary('deck', 'What is new in 0.3', 1700, { version: 1 }),
  summary('book', 'Check-ins in December', 4000, { version: 2 }),
  summary('flow', 'How a check-in travels', 4400, { version: 1 }),
  summary('landing', 'New landing page', 6000, { project: '/work/landing-page' }),
  summary('old', 'The old weekly report', 40_000, { deletedAt: Date.now() - 28.2 * DAY }),
  summary('notes', 'Notes of December 9', 24_000, { deletedAt: Date.now() - 16.2 * DAY }),
]
let threads: CommentThread[] = [
  ['Is orange too loud for running?', 'small', 30],
  ['A title that says the result reads better.', 'h1', 25],
].map(([body, tag, minutes], i) => ({
  id: `thr_${i}`,
  anchor: {
    version: 4,
    path: 'index.html',
    page: null,
    offset: report.indexOf(`<${tag}>`),
    tag: tag as string,
    text: '',
    missing: false,
  },
  comments: [
    {
      n: 1,
      author: { session: null } as never,
      createdAt: ago(minutes as number),
      sentAt: null,
      body: body as string,
    },
  ],
  resolvedAt: null,
  sentAt: null,
  sentTo: null,
}))
let published: SharingStatus['published'] = [
  ['ways', 'public'],
  ['landing', 'public'],
  ['deck', 'code'],
].map(([id, access]) => ({
  id: id!,
  url: `https://kettu.page/${id}-x7k2`,
  version: 1,
  publishedAt: ago(900),
  target: 'kettu',
  otherAccount: false,
  accountEmail: null,
  access: access as 'public',
  code: access === 'code' ? 'k4m9qz' : null,
  codeLocked: false,
}))
const sharing = (): SharingStatus => ({
  kettu: { account: { email: 'alex@example.com' }, storage: null },
  cloudflare: null,
  published,
  auto: { enabled: true, notice: false, blocked: [] },
})
const bytes = (value: string) => new TextEncoder().encode(value)

/** What the demo's first computer answers about what was made on it. */
export function artifactAnswers(hostId: string, method: string, params: any): unknown {
  const here = !hostId.includes('box')
  const change = (id: string, next: Partial<ArtifactSummary>) => {
    all = all.map((a) => (a.id === id ? { ...a, ...next } : a))
    emit(hostId, { type: 'artifacts.changed' } as never)
  }
  const talk = (next: CommentThread[]) => {
    threads = next
    emit(hostId, { type: 'artifacts.comments', id: params.id })
  }
  const share = (next: typeof published) => {
    published = next
    emit(hostId, { type: 'sharing.changed', status: sharing() } as never)
    return { status: sharing() }
  }
  const mine = published.find((p) => p.id === params?.id)
  switch (method) {
    case 'artifacts.list':
      return here ? all.filter((a) => !!a.deletedAt === !!params?.deleted) : []
    case 'artifacts.read': {
      const of = all.find((a) => a.id === params.id)
      const { files, type } = made[params.id]!
      if (!of) throw new Error('not found')
      return {
        title: of.title,
        version: params.version ?? of.version,
        html: type ? '' : (files['index.html'] ?? ''),
        files: Object.entries(files).map(([path, value]) => ({
          path,
          size: value.length,
          type: '',
        })),
        type: type ? { name: type, format: 1 } : null,
        strict: false,
      } satisfies ArtifactContent
    }
    case 'artifacts.file': {
      const value = made[params.id]!.files[params.path]!
      const type = {
        svg: 'image/svg+xml',
        json: 'application/json',
        css: 'text/css',
        js: 'text/javascript',
      }[params.path.split('.').pop() as string]
      return { type: type ?? 'text/plain', bytes: bytes(value).buffer }
    }
    case 'artifacts.versions': {
      const of = all.find((a) => a.id === params.id)!
      const notes = [
        'The first one',
        'The chart by day',
        'A bar for each habit',
        'With the runs made up for',
      ]
      return Array.from({ length: of.version }, (_, i) => ({
        version: i + 1,
        createdAt: of.updatedAt - (of.version - i - 1) * 9 * 3_600_000,
        author: 'midnight',
        note: notes[i] ?? null,
        size: 20_000,
      }))
    }
    case 'artifacts.restoreVersion': {
      const of = all.find((a) => a.id === params.id)!
      change(params.id, { version: of.version + 1, updatedAt: Date.now() })
      emit(hostId, { type: 'artifacts.version', id: params.id, version: of.version + 1 })
      return { version: of.version + 1 }
    }
    case 'artifacts.rename':
      return change(params.id, { title: params.title })
    case 'artifacts.delete':
      if (params.permanently) {
        all = all.filter((a) => a.id !== params.id)
        return emit(hostId, { type: 'artifacts.changed' } as never)
      }
      return change(params.id, { deletedAt: Date.now() })
    case 'artifacts.undelete':
      return change(params.id, { deletedAt: null })
    case 'artifacts.comments':
      return params.id === 'report' ? threads : []
    case 'artifacts.comment':
      return talk([
        ...threads,
        {
          ...threads[0]!,
          id: `thr_${threads.length}`,
          anchor: params.anchor,
          comments: [{ ...threads[0]!.comments[0]!, body: params.body, createdAt: Date.now() }],
          resolvedAt: null,
        },
      ])
    case 'artifacts.reply':
      return talk(
        threads.map((th) =>
          th.id === params.threadId
            ? {
                ...th,
                comments: [
                  ...th.comments,
                  {
                    ...th.comments[0]!,
                    n: th.comments.length + 1,
                    body: params.body,
                    createdAt: Date.now(),
                  },
                ],
              }
            : th,
        ),
      )
    case 'artifacts.resolve':
      return talk(
        threads.map((th) =>
          th.id === params.threadId
            ? { ...th, resolvedAt: params.resolved ? Date.now() : null }
            : th,
        ),
      )
    case 'artifacts.markSent':
      return talk(
        threads.map((th) =>
          params.threadIds.includes(th.id) ? { ...th, sentAt: Date.now() } : th,
        ),
      )
    case 'artifacts.seen':
      return { seen: params.version }
    case 'sharing.status':
      return sharing()
    case 'sharing.visitors':
      return 2
    case 'sharing.publish':
      return share([
        ...published,
        {
          ...published[0]!,
          id: params.id,
          url: `https://kettu.page/${params.id}-x7k2`,
          version: params.version,
          access: params.access,
          code: params.access === 'code' ? 'k4m9qz' : null,
        },
      ])
    case 'sharing.setAccess':
      return share(
        published.map((p) =>
          p === mine
            ? { ...p, access: params.access, code: params.access === 'code' ? 'k4m9qz' : null }
            : p,
        ),
      )
    case 'sharing.unpublish':
      return share(published.filter((p) => p !== mine))
    case 'sharing.newCode':
      return share(published.map((p) => (p === mine ? { ...p, code: 'w8x2ht' } : p)))
  }
  return undefined
}
