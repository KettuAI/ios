import { expect, test, vi } from 'vitest'
import type { PlanLimit } from '@shared/agent-host'
import type { RequestTurn } from '@shared/model-requests'
import { countOf, fillOf, partsOf } from '@/core/context'
import { groupsOf } from '@/core/limits'
import { joined } from '@/core/requests'
import { breakdown } from '@/dev/usage'
import { brief, countdown, money } from '@/i18n/number'

// Nothing here asks a computer.
vi.mock('@/core/net/hosts', () => ({ request: vi.fn(), useHosts: vi.fn() }))

const limit = (window: string, label: string) =>
  ({ window, label, usedPercent: 10, resetsAt: null, state: 'ok', observedAt: 0 }) as PlanLimit

test('the context is what its parts add up to, without the room kept free', () => {
  const parts = partsOf(breakdown(124_000, 200_000))
  expect(parts.map((p) => p.color)).toEqual([0, 1, 2, 3, 4, 5, 'kept'])
  expect(parts[1]!.items).toHaveLength(3)
  expect(fillOf({ used: 9, size: 200_000 }, parts)).toMatchObject({
    used: 124_000,
    percent: 62,
    left: 43_000,
  })
  expect(countOf('1.2k')).toBe(1200)
})

test('allowances stand by what they count, the ones in use first', () => {
  const week = limit('seven_day', 'Weekly')
  const hours = limit('five_hour', '5-hour')
  const opus = limit('seven_day_opus', 'Weekly · Opus')
  const sonnet = limit('seven_day_sonnet', 'Weekly · Sonnet')
  expect(groupsOf([week, hours], [week, hours])).toMatchObject([
    { title: null, current: false, limits: [{ limit: hours }, { limit: week }] },
  ])
  expect(groupsOf([opus, sonnet, week, hours], [week, hours, opus])).toMatchObject([
    { current: true, limits: [{ limit: hours }, { limit: week }] },
    { current: false, limits: [{ name: 'Opus' }, { name: 'Sonnet' }] },
  ])
})

test('a turn cut by two pages keeps the requests of both, the newer word on each', () => {
  const turn = (id: string, ...requests: [string, string][]) =>
    ({
      id,
      index: null,
      prompt: '',
      startedAt: null,
      requests: requests.map(([id, status]) => ({ id, status })),
    }) as unknown as RequestTurn
  const all = joined(
    [turn('a', ['1', 'done']), turn('b', ['2', 'done'], ['3', 'running'])],
    [turn('b', ['3', 'done'], ['4', 'running']), turn('c', ['5', 'running'])],
  )
  expect(all.map((t) => t.requests.map((r) => r.id + r.status))).toEqual([
    ['1done'],
    ['2done', '3done', '4running'],
    ['5running'],
  ])
})

test('figures are short', () => {
  expect([612, 999.7, 38_200, 99_960, 124_000, 999_600, 1_760_000].map(brief)).toEqual([
    '612',
    '1K',
    '38.2K',
    '100K',
    '124K',
    '1M',
    '1.76M',
  ])
  expect([money(1.3), money(0.001), money(2, 'PLN')]).toEqual(['$1.30', '<$0.01', '2.00 PLN'])
  expect(countdown(3_520_000)).toBe('58:40')
})
