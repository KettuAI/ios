// Written out here, since HarmonyOS has no Intl.
const trimmed = (n: number, digits: number) => String(Number(n.toFixed(digits)))

/** A count as short as a row has room for: 612, 38.2K, 124K, 1.76M. */
export function brief(n: number): string {
  if (n < 999.5) return String(Math.round(n))
  if (n < 999_500) return `${trimmed(n / 1000, n < 99_950 ? 1 : 0)}K`
  return `${trimmed(n / 1e6, n < 9_995_000 ? 2 : 1)}M`
}
const signs: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', CNY: '¥', JPY: '¥' }
export function money(amount: number, currency = 'USD'): string {
  const sign = signs[currency.toUpperCase()]
  const figure = amount > 0 && amount < 0.005 ? '<0.01' : amount.toFixed(2)
  return sign ? figure.replace(/^(<?)/, `$1${sign}`) : `${figure} ${currency}`.trim()
}
/** What was measured, such as tokens a second: whole from ten on. */
export const measure = (n: number) => trimmed(n, n >= 10 ? 0 : 1)
/** Minutes and seconds that are left. */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
/** Room on a disk, in the decimal units its maker and the system count in; memory in `1024`s. */
export function bytes(n: number, step = 1000): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  while (n >= step && i < units.length - 1) {
    n /= step
    i++
  }
  return `${trimmed(n, n >= 100 || i < 2 ? 0 : 1)} ${units[i]}`
}
