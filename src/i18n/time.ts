import { useEffect, useState } from 'react'
import { currentLanguage, t } from '.'

// Written out here, since HarmonyOS has no Intl.
const DAY = 86_400_000
const two = (n: number) => String(n).padStart(2, '0')
const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const jours = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const midnight = (at: Date) => new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime()

/** When something happened, as short as a row has room for: today's hour, then the day. */
export function when(at: number, now = Date.now()): string {
  const d = new Date(at)
  const english = currentLanguage() === 'en'
  // Rounded, since a day is an hour shorter or longer when the clocks change.
  const ago = Math.round((midnight(new Date(now)) - midnight(d)) / DAY)
  if (ago <= 0) return `${d.getHours()}:${two(d.getMinutes())}`
  if (ago === 1) return t('Yesterday')
  if (ago < 7) return (english ? days : jours)[d.getDay()]!
  const day = english
    ? `${months[d.getMonth()]} ${d.getDate()}`
    : `${d.getMonth() + 1}月${d.getDate()}日`
  if (d.getFullYear() === new Date(now).getFullYear()) return day
  return english ? `${day}, ${d.getFullYear()}` : `${d.getFullYear()}年${day}`
}

/** The hour to the second. */
export function clockOf(at: number): string {
  const d = new Date(at)
  return `${d.getHours()}:${two(d.getMinutes())}:${two(d.getSeconds())}`
}

/** How long something took or has taken. */
export function lasting(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000))
  if (s < 60) return t('{n} s', { n: s })
  const m = Math.floor(s / 60)
  if (m < 60) return t('{n} min', { n: m })
  return t('{h} h {m} min', { h: Math.floor(m / 60), m: m % 60 })
}

/** When something will happen, such as an allowance that starts anew: the hour today, the day and hour this week, then the date. */
export function until(at: number, now = Date.now()): string {
  const d = new Date(at)
  const clock = `${d.getHours()}:${two(d.getMinutes())}`
  const ahead = Math.round((midnight(d) - midnight(new Date(now))) / DAY)
  if (ahead <= 0) return clock
  const english = currentLanguage() === 'en'
  if (ahead < 7) return `${(english ? days : jours)[d.getDay()]} ${clock}`
  return english
    ? `${months[d.getMonth()]} ${d.getDate()}`
    : `${d.getMonth() + 1}月${d.getDate()}日`
}

/** The time, kept up every `ms` while it is on the screen. */
export function useNow(ms: number): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(timer)
  }, [ms])
  return now
}
