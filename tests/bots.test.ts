import { expect, test } from 'vitest'
import type { BotRequest, BotView } from '@shared/bots'
import { chatOf, onHand, openChats, stepsOf } from '@/core/bots'
import type { Lists } from '@/core/net/lists'
import { inBubbles, type Row } from '@/core/rows'

const chat = (id: string, sessionId: string | null, archived = false) => ({
  id,
  kind: 'user',
  sessionId,
  title: id,
  archived,
  createdAt: 0,
  updatedAt: 0,
})
const bot = {
  id: 'dev',
  mainSessionId: 's2',
  chats: [chat('a', 's1'), chat('b', 's2'), chat('c', 's3', true)],
} as unknown as BotView
const work = (id: string, status: BotRequest['status'], more: Partial<BotRequest> = {}) =>
  ({ id, botId: 'dev', status, createdAt: 0, archivedAt: null, ...more }) as BotRequest

test('the main chat of a Bot comes first and archived ones stay out', () => {
  expect(openChats(bot).map((c) => c.id)).toEqual(['b', 'a'])
  expect(chatOf([bot], 's3')?.chat?.id).toBe('c')
  expect(chatOf([bot], 's9')).toBeUndefined()
})

test('what waits for the user leads what a Bot has on its hands', () => {
  const all = [
    work('q', 'queued'),
    work('r', 'running'),
    work('w', 'waiting_user'),
    work('d', 'delivered'),
    work('x', 'running', { botId: 'ops' }),
  ]
  expect(onHand({ work: all } as unknown as Lists, 'dev').map((w) => w.id)).toEqual(['w', 'r', 'q'])
})

test('a piece of work says how far it got', () => {
  expect(stepsOf(work('q', 'queued'))).toEqual(['now', 'todo', 'todo', 'todo'])
  expect(stepsOf(work('r', 'running'))).toEqual(['done', 'now', 'todo', 'todo'])
  expect(stepsOf(work('f', 'failed'))).toEqual(['done', 'bad', 'todo', 'todo'])
  expect(stepsOf(work('d', 'delivered'))).toEqual(['done', 'done', 'done', 'done'])
})

test('the blocks of one reply share a bubble', () => {
  const md = (key: string) => ({ type: 'md', key }) as unknown as Row
  const rows = inBubbles([md('a'), md('b'), { type: 'status', key: 's' } as Row, md('c')])
  expect(rows.map((r) => (r.type === 'md' ? r.at : null))).toEqual([
    { first: true, last: false },
    { first: false, last: true },
    null,
    { first: true, last: true },
  ])
})
