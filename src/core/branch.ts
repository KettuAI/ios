import { useEffect, useState } from 'react'
import type { GitStatus } from '@shared/git'
import { request } from './net/hosts'

/** The branch a folder is on, read when it is shown and again when a turn begins or ends. */
export function useBranch(
  hostId: string,
  projectPath: string | undefined,
  running: boolean,
): string | undefined {
  const [branch, setBranch] = useState<string>()
  useEffect(() => {
    if (!projectPath) return
    let here = true
    request<GitStatus>(hostId, 'git.status', { projectPath })
      .then((status) => here && setBranch(status.head.branch ?? undefined))
      .catch(() => undefined)
    return () => {
      here = false
      void request(hostId, 'git.unwatch', { projectPath }).catch(() => undefined)
    }
  }, [hostId, projectPath, running])
  return projectPath ? branch : undefined
}
