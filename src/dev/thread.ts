/** The test conversation: the same 100 turns the native app's bench thread has, word for word. */
export type Entry =
  | { kind: 'user'; id: string; text: string }
  | { kind: 'ended'; id: string; title: string; agent: string }
  | { kind: 'session_message'; id: string; text: string; title: string }
  | { kind: 'thought'; id: string; markdown: string; durationMs: number }
  | Tool
  | { kind: 'agent'; id: string; markdown: string; streaming: boolean }
  | { kind: 'subagent'; id: string; which: number }
  | { kind: 'session_started'; id: string; which: number }
  | { kind: 'turn_end'; id: string; seconds: number }

export type Tool = {
  kind: 'tool'
  id: string
  tool: 'read' | 'search' | 'edit' | 'execute' | 'report'
  title: string
  file?: string
  status: 'in_progress' | 'completed'
  output?: string
  diff?: { old: string; new: string }
}

export const TURNS = 100
const asks = [
  'Why does the streak reset at midnight?',
  'Plan the report command',
  'Add a --json flag to the report command. Same columns as the table.',
  'Does --json honor the date range too?',
  'Run the whole suite before you commit',
  'Now add the same flag to the export command',
  'Open a PR when it passes',
  'Add shell completions',
  'Why does zsh completion print twice?',
  'Speed up the sync job',
  'Retry sync on a 503',
  'Add a weekly habit grid view',
]
const files = [
  'src/report/rows.ts',
  'src/report/json.ts',
  'src/report/table.ts',
  'src/cli/report.ts',
  'test/report.test.ts',
  'src/sync/retry.ts',
  'src/streak.ts',
  'README.md',
]
const thought =
  "The rows are built twice, once for the table and once for the JSON. If `formatRow` moves into `rows.ts`, both writers share it and the columns can't drift apart. I should check its callers first, then the tests that pin the table's spacing, since those would break if a column moved."
const midReply =
  'I found where the rows are built. `formatRow` runs in both writers, so I move it into `rows.ts` and point the table and the JSON at it.'

const oldCode = `export function formatRow(habit: Habit, day: Date): string {
  const done = habit.days.has(isoDay(day))
  return [isoDay(day), habit.name, String(habit.streak), done ? "yes" : "no"].join("  ")
}

export function printTable(rows: string[]): void {
  for (const row of rows) console.log(row)
}`

const code = (n: number) => `export interface Row {
  date: string
  habit: string
  streak: number
  done: boolean
  rate: number
}

export function formatRow(habit: Habit, day: Date, window = ${30 + (n % 5)}): Row {
  const key = isoDay(day)
  const days = lastDays(day, window)
  const done = days.filter((d) => habit.days.has(d)).length
  return {
    date: key,
    habit: habit.name,
    streak: habit.streak,
    done: habit.days.has(key),
    rate: days.length === 0 ? 0 : done / days.length,
  }
}

export function toTable(rows: Row[]): string[] {
  return rows.map((row) =>
    [row.date, row.habit, String(row.streak), row.done ? "yes" : "no", percent(row.rate)].join("  "),
  )
}`

const testOutput = (n: number) =>
  [
    '> habit-tracker@0.4.2 test',
    '> vitest run --filter report',
    '',
    ...Array.from(
      { length: 24 },
      (_, i) => ` ✓ report > row ${i + 1} keeps its columns (${2 + ((i * 3 + n) % 9)} ms)`,
    ),
    '',
    ' Test Files  3 passed (3)',
    `      Tests  ${24 + (n % 4)} passed (${24 + (n % 4)})`,
    `   Duration  ${1 + (n % 3)}.${n % 10}s`,
  ].join('\n')

function maths(n: number): string {
  const t = n + 1
  const days = 30 + (n % 5)
  const done = days - 1 - (n % 6)
  const r = String.raw
  return [
    '$$',
    r`r_{${t}} = \frac{1}{${days}} \sum_{i=1}^{${days}} d_{${t},i}`,
    '$$',
    '',
    `so a ${days}-day window with ${done} days done gives $r_{${t}} = ${done}/${days} \\approx ${(done / days).toFixed(2)}$, ` +
      `which the table rounds to ${Math.round((done * 100) / days)}%. The streak $s_{${t}} = ${n % 40}$ counts back ` +
      `from today and stops at the first day missed, so one missed day costs $\\Delta r_{${t}} = 1/${days}$ of the rate ` +
      `and starts the streak again. The weekly grid has $w_{${t}} = \\lceil ${days}/7 \\rceil = ${Math.floor((days + 6) / 7)}$ rows, ` +
      `each day is $d_{${t},i} \\in \\{0, 1\\}$, and the trend line averages two windows, $\\bar{r}_{${t}} = (r_{${t}} + r_{${n}})/2$.`,
  ].join('\n')
}

const reply = (n: number) => `## What changed in turn ${n + 1}

The report now builds its rows once and writes them as a table or as JSON, so the two can't drift apart again. \`formatRow\` returns a \`Row\`, the table formats it with the same spacing as before, and the JSON writer prints the objects as they are. Nothing changes for anyone who runs the command without a flag.

- \`--json\` prints one object per row, with ISO 8601 dates in the user's time zone.
- \`--from\` and \`--to\` filter the rows before either writer runs, so a range works the same way.
- An empty range prints \`[]\` and exits with 0, which scripts can rely on.
- The window for the completion rate is ${30 + (n % 5)} days, the same as the weekly grid.

\`\`\`ts
${code(n)}
\`\`\`

| Column | Table | JSON | Notes |
| --- | --- | --- | --- |
| date | 2026-11-${10 + (n % 18)} | "2026-11-${10 + (n % 18)}" | local midnight, never UTC |
| habit | Read | "Read" | as the user named it |
| streak | ${n % 40} | ${n % 40} | days in a row, today included |
| done | yes | true | whether today is done |
| rate | ${80 + (n % 20)}% | 0.${80 + (n % 20)} | share of the window done |

The completion rate is the share of days done in the window:

${maths(n)}

I ran the report tests and the whole suite: **all ${24 + (n % 4)} tests pass**, and the snapshot of the table is unchanged. See the [report docs](https://example.com/docs/report) for the flags; I updated the examples there, and \`pnpm lint\` is clean.`

function opening(n: number): Entry {
  if (n % 4 === 0)
    return { kind: 'ended', id: `r-${n}`, title: 'Review the --json flag', agent: 'Codex' }
  if (n % 4 === 2)
    return {
      kind: 'session_message',
      id: `q-${n}`,
      title: 'Add a --csv flag',
      text: `The CSV writer needs the same columns. Can \`formatRow\` give me the window as well, ${30 + (n % 5)} days?`,
    }
  return { kind: 'user', id: `u-${n}`, text: asks[n % asks.length] }
}

function tool(n: number, step: number): Tool {
  const file = files[(n + step) % files.length]
  const base = { kind: 'tool' as const, id: `t-${n}-${step}`, status: 'completed' as const }
  switch (step % 4) {
    case 0:
      return { ...base, tool: 'read', title: file, file }
    case 1:
      return {
        ...base,
        tool: 'search',
        title: 'formatRow',
        output: Array.from(
          { length: 9 },
          (_, i) => `${files[(i + step) % files.length]}:${12 + i * 7}`,
        ).join('\n'),
      }
    case 2:
      return { ...base, tool: 'edit', title: file, file, diff: { old: oldCode, new: code(n) } }
    default:
      return { ...base, tool: 'execute', title: 'pnpm test --filter report', output: testOutput(n) }
  }
}

export function turn(n: number): Entry[] {
  const all: Entry[] = [
    opening(n),
    { kind: 'thought', id: `th-${n}`, markdown: thought, durationMs: 4200 },
  ]
  for (let s = 0; s < 8; s++) all.push(tool(n, s))
  all.push({ kind: 'agent', id: `m-${n}-a`, markdown: midReply, streaming: false })
  all.push({ kind: 'subagent', id: `sa-${n}`, which: n % 4 })
  all.push({ kind: 'session_started', id: `ss-${n}`, which: n % 2 })
  for (let s = 8; s < 16; s++) all.push(tool(n, s))
  if (n % 2 === 1)
    all.push({
      kind: 'tool',
      id: `rs-${n}`,
      tool: 'report',
      title: 'The report writes rows once, as a table or JSON.',
      status: 'completed',
    })
  all.push({ kind: 'agent', id: `m-${n}-b`, markdown: reply(n), streaming: false })
  all.push({ kind: 'turn_end', id: `end-${n}`, seconds: 95 })
  return all
}
