import type { ConfigOption } from '@shared/config-option'
import { t, type Text } from '@/i18n'

/** What the agents call the same permission, in the app's words. Any other name stands as it came. */
const modes: [RegExp, Text][] = [
  [/^(default|manual|ask|always ask|ask (for )?permissions?|ask before edits?)$/i, 'Always ask'],
  [/^(accept|auto.accept) edits?$/i, 'Accept edits'],
  [/^plan( mode| only)?$/i, 'Plan only'],
  [/^auto( mode)?$/i, 'Auto'],
  [/^(full access|bypass permissions|yolo( mode)?)$/i, 'Full access'],
  [/^read[ -]only$/i, 'Read only'],
]
type Choice = NonNullable<ConfigOption['choices']>[number]
export function choiceName(option: ConfigOption, choice: Choice): string {
  const known =
    option.category === 'mode' && modes.find(([pattern]) => pattern.test(choice.name.trim()))
  return known ? t(known[1]) : choice.name
}
export function chosen(option?: ConfigOption): string | undefined {
  const choice = option?.choices?.find((c) => c.value === option.value)
  return option && choice && choiceName(option, choice)
}
/** A mode in which the agent never asks. */
export const isOpenMode = (value: unknown) => /bypass|full|danger|yolo/i.test(String(value))
