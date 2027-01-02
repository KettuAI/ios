import type { KettuRole, SessionSummary } from '@shared/agent-host'
import type { BranchList, GitStatus } from '@shared/git'
import { useSaid } from '@/core/drafts'
import { listsOf } from '@/core/net/lists'
import { settings } from './computer'

export const showSaid = () =>
  useSaid.setState({
    said: [
      'Run the tests and fix what fails',
      'Make one pull request of what is not committed',
      'Look at the latest crashes, the most common first',
    ],
  })

const day = 86_400_000
const branches: [string, number][] = [
  ['feat/report', 0],
  ['main', 1],
  ['fix/streak-reset', 1],
  ['chore/deps', 6],
]
const checkout = (project: string): Partial<GitStatus> => ({
  projectPath: project,
  repo: project.includes('notes') ? null : { root: project, gitDir: `${project}/.git` },
  head: {
    branch: project.includes('habit') ? 'feat/report' : 'main',
    oid: '4b825dc642cb6eb9a060e54bf8d69288fbee4904',
    detached: false,
  },
  changes: { staged: 1, unstaged: 2, untracked: 0, conflicted: 0 } as GitStatus['changes'],
})
const role = (title: string, suggests: KettuRole['suggests']): KettuRole => ({
  ref: title,
  title,
  description: '',
  suggests,
  origin: { kind: 'user' } as never,
})
let count = 0

/** What a computer answers while a session is being set up; undefined for everything else. */
export function setsUp(hostId: string, method: string, params: any): unknown {
  switch (method) {
    case 'git.status':
      return checkout(params.projectPath)
    case 'git.branches':
      return {
        branches: branches.map(([name, days]) => ({
          name,
          committedAt: Date.now() - days * day,
        })),
        remoteBranches: [
          { name: 'origin/main', committedAt: Date.now() - day },
          { name: 'origin/release', committedAt: Date.now() - 9 * day },
        ],
        remotes: [],
      } as unknown as BranchList
    case 'projects.worktreeSettings':
      return { branchTemplate: 'feat/{slug}' }
    case 'roles.list':
      return {
        roles: [
          role('Reviewer', { agent: 'claude-code', model: 'Opus 5.6', effort: 'High' }),
          role('Release manager', { agent: 'codex' }),
          role('Scribe', {}),
        ],
      }
    case 'sessions.prepare':
      return {
        id: `ready-${++count}`,
        agentId: params.agentId,
        projectPath: params.projectPath,
        prepared: {
          config: settings(params.agentId).map((o) => ({
            ...o,
            value: params.options?.[o.id] ?? o.value,
          })),
          commands: [],
          notices: [],
          openedAt: Date.now(),
        },
      }
    case 'sessions.search': {
      const all = Object.values(listsOf(hostId).sessions)
      const at = all.find((s) => s.id === 'midnight')
      return {
        hits:
          at && 'streak'.includes(params.query)
            ? [
                {
                  sessionId: 'json',
                  pos: 1,
                  entryId: 'x',
                  role: 'agent',
                  snippet: '… the report now has the streak of each habit beside its name …',
                },
              ]
            : [],
      }
    }
    case 'host.load.watch': {
      const gb = 2 ** 30
      const busy = hostId.includes('box')
      return {
        load: {
          at: Date.now(),
          cpu: { percent: busy ? 81 : 34, cores: 12 },
          memory: {
            used: (busy ? 29 : 22) * gb,
            total: 32 * gb,
            state: busy ? 'tight' : 'plenty',
          },
        },
      }
    }
    default:
      return undefined
  }
}
export const started = (params: any): SessionSummary =>
  ({
    id: `made-${++count}`,
    agentId: params.agentId,
    title: params.prompt?.find((c: { text?: string }) => c.text)?.text?.slice(0, 40) ?? null,
    projectPath: params.projectPath ?? '/scratch',
    scratch: params.projectPath === null,
    status: 'running',
    attention: 'none',
    permissionCount: 0,
    updatedAt: Date.now(),
    createdAt: Date.now(),
    origin: 'user',
    parentId: null,
  }) as unknown as SessionSummary
