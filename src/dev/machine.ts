import type { HostLoad } from '@shared/host-load'
import type { MemoryEntry, MemoryScope } from '@shared/memory'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { putLoad } from '@/core/load'
import { artifactAnswers } from './artifacts'
import { botAnswers } from './bots'

const GB = 2 ** 30
const DAY = 86_400_000
const load = (busy: boolean, step: number): HostLoad => ({
  at: Date.now(),
  cpu: {
    percent: (busy ? 76 : 34) + Math.sin(step * 0.7) * 10 + Math.sin(step * 1.9) * 6,
    cores: busy ? 16 : 12,
  },
  memory: {
    used: (busy ? 29 : 21.8 + Math.sin(step) * 0.3) * GB,
    total: 32 * GB,
    state: busy ? 'tight' : ('plenty' as never),
  },
  disk: { name: 'Data', free: 391e9, total: 994e9 },
  network: {
    receivePerSecond: 420_000 + Math.sin(step) * 300_000,
    sendPerSecond: 88_000 + Math.cos(step) * 40_000,
  },
  io: { readPerSecond: 2_400_000, writePerSecond: 860_000 },
  ...(busy ? {} : { battery: { percent: 82, charging: true, onBattery: false } }),
})

const entry = (id: string, title: string, description: string, days = 1): MemoryEntry => ({
  id,
  title,
  description,
  body: `${description}\n\n**Why:** in December someone checked in from Tokyo and the streak started over.`,
  createdAt: Date.now() - days * DAY,
  updatedAt: Date.now() - days * DAY,
  source: { agentId: 'claude-code', sessionId: 'midnight' },
})
const memories: Record<string, MemoryEntry[]> = {
  '': [
    entry('answers', 'Answer in plain words', 'Short sentences, code and commits in English.', 9),
    entry('pictures', 'Show a picture first', 'Interface changes need a yes before the code.', 4),
  ],
  'habit-tracker': [
    entry(
      'zone',
      'Days follow the user’s time zone',
      'Never UTC: a streak ends at their midnight.',
    ),
    entry('port', 'The dev server uses port 5180', '5173 is taken by another project.', 2),
    entry('tests', 'Tests run with pnpm test', 'Not npm, which would change the lock file.', 3),
    entry('grid', 'The grid starts on Monday', 'Everywhere, also where weeks start on Sunday.', 5),
    entry(
      'icons',
      'Icons come from one font',
      'Add new ones with the script, never as pictures.',
      6,
    ),
  ],
  'kettu-mobile': [entry('sim', 'One simulator at a time', 'Two fill the memory.', 2)],
}
const at = (scope: MemoryScope) =>
  scope.layer === 'project'
    ? scope.project.replace(/.*\//, '')
    : scope.layer === 'bot'
      ? 'kettu-mobile'
      : ''

/** What the computer itself is asked in the demo: its load, settings, memory and storage. */
export function machine(hostId: string) {
  const busy = hostId.includes('box')
  const { general, ...rest } = DEFAULT_SETTINGS
  let settings = {
    ...rest,
    general: { ...general, strictPermissions: false, defaultAgent: 'claude-code' },
    computerUse: {
      ...rest.computerUse,
      enabled: true,
      allowedApps: [
        { id: 'com.apple.Notes', name: 'Notes' },
        { id: 'com.figma.Desktop', name: 'Figma' },
      ],
    },
  }
  let devices = ['iPhone 17 Pro', 'Pixel 10']
  let caches = 1.4e9
  let timer: ReturnType<typeof setInterval> | undefined
  let step = 0
  const storage = () => {
    const part = (id: string, bytes: number, cleanable: boolean) => ({
      id,
      bytes,
      fileCount: 1,
      protected: !cleanable,
      cleanable,
    })
    const categories = [
      part('threads', 2.1e9, false),
      part('caches', caches, true),
      part('rotatedLogs', 86e6, true),
      part('searchIndex', 310e6, true),
    ]
    const sum = (of: typeof categories) => of.reduce((n, c) => n + c.bytes, 0)
    return {
      scannedAt: Date.now(),
      totalBytes: sum(categories),
      cleanableBytes: sum(categories.filter((c) => c.cleanable)),
      protectedBytes: 2.1e9,
      categories,
    }
  }
  return (method: string, params: any): unknown => {
    switch (method) {
      case 'host.load.watch':
        clearInterval(timer)
        timer = setInterval(() => putLoad(hostId, load(busy, ++step)), 2000)
        for (let past = 29; past > 0; past--)
          putLoad(hostId, { ...load(busy, step - past), at: Date.now() - past * 2000 })
        return { load: load(busy, step) }
      case 'host.load.unwatch':
        return clearInterval(timer)
      case 'settings.get':
        return settings
      case 'settings.update': {
        const next: Record<string, unknown> = { ...settings }
        for (const [key, value] of Object.entries(params.patch))
          next[key] =
            value && typeof value === 'object' && !Array.isArray(value)
              ? { ...(next[key] as object), ...value }
              : value
        return (settings = next as typeof settings)
      }
      case 'memory.overview':
        return {
          enabled: true,
          global: memories[''],
          projects: Object.entries(memories)
            .filter(([name]) => name)
            .map(([name, all]) => ({ path: `/work/${name}`, name, count: all.length })),
          importable: 0,
        }
      case 'memory.list':
      case 'memory.query': {
        const text = (params.query ?? '').toLowerCase()
        const all = (memories[at(params.scope)] ?? []).filter((e) =>
          `${e.title} ${e.description}`.toLowerCase().includes(text),
        )
        const items = all.slice(params.offset ?? 0, (params.offset ?? 0) + (params.limit ?? 50))
        return method === 'memory.list' ? items : { items, hasMore: false, total: all.length }
      }
      case 'memory.save':
        return { ...entry(params.id ?? 'new', params.draft.title, '', 0), ...params.draft }
      case 'devices.allowed':
        return { deviceIds: devices }
      case 'devices.forget':
        return (devices = devices.filter((d) => d !== params.deviceId))
      case 'devices.list':
        return [{ id: 'iPhone 17 Pro', name: 'iPhone 17 Pro', osVersion: 'iOS 27.3' }]
      case 'artifacts.consents':
        return []
      case 'computer.status':
        return {
          driver: true,
          accessibility: 'granted',
          screenRecording: 'granted',
          fullDiskAccess: 'denied',
        }
      case 'storage.scan':
        return storage()
      case 'storage.clean':
        caches = 0
        return undefined
      case 'host.info':
        return { version: '0.1.112', system: busy ? 'Debian 13' : 'macOS 27.1' }
      case 'remote.status':
        return {
          online: ['phone'],
          devices: [
            {
              id: 'phone',
              name: 'iPhone',
              kind: 'ios',
              model: 'iPhone 17 Pro',
              platform: 'iOS 27.3',
            },
            {
              id: 'web',
              name: 'Safari',
              kind: 'web',
              model: '',
              platform: 'macOS',
              lastConnectedAt: Date.now() - 2 * DAY,
            },
          ],
        }
      case 'agents.autoCompact':
        return params.agentId === 'antigravity'
          ? null
          : {
              unit: 'window',
              min: 1,
              max: 1_000_000,
              all: null,
              allOther: null,
              models: null,
              file: null,
            }
      default:
        return artifactAnswers(hostId, method, params) ?? botAnswers(hostId, method, params)
    }
  }
}
