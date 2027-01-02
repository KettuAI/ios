import { request } from './net/hosts'

// What the user does to a session from a menu. A caller shows what went wrong.
export const rename = (hostId: string, sessionId: string, title: string) =>
  request(hostId, 'sessions.rename', { sessionId, title })
export const pin = (hostId: string, sessionId: string, pinned: boolean) =>
  request(hostId, 'sessions.pin', { sessionId, pinned })
export const archive = (hostId: string, sessionId: string) =>
  request(hostId, 'sessions.archive', { sessionId })
export const remove = (hostId: string, sessionId: string) =>
  request(hostId, 'sessions.delete', { sessionId })
export const markUnread = (hostId: string, sessionId: string, unread: boolean) =>
  request(hostId, 'sessions.markUnread', { sessionId, unread })
