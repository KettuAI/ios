import { I18nManager, Platform, Settings } from 'react-native'
import chinese from './zh-Hans.json'

/** Every text of the app, by its English. A text without its Chinese does not compile. */
export type Text = keyof typeof chinese
type Values = Record<string, string | number>

export type Language = 'en' | 'zh-Hans'
// iOS keeps the languages among its settings, the one picked for this app first.
const locale = (): string =>
  (Platform.OS === 'ios'
    ? (Settings.get('AppleLanguages') as string[] | undefined)?.[0]
    : I18nManager.getConstants().localeIdentifier) ?? ''
const system = (): Language => (/^zh/i.test(locale()) ? 'zh-Hans' : 'en')

let language: Language = system()
export const currentLanguage = () => language
/** Takes effect for what is drawn from then on, so it is set before the first page. */
export const setLanguage = (picked: Language | 'system') => {
  language = picked === 'system' ? system() : picked
}

/** `{name}` stands for a value; `{n|file|files}` for a count and the word that goes with it in English. */
export function fill(text: string, values: Values = {}): string {
  return text.replace(
    /\{(\w+)(?:\|([^|}]*)\|([^}]*))?\}/g,
    (whole, name: string, one?: string, many?: string) => {
      const value = values[name]
      if (value === undefined) return whole
      return many === undefined ? String(value) : `${value} ${value === 1 ? one : many}`
    },
  )
}

export const t = (text: Text, values?: Values): string =>
  fill(language === 'en' ? text : chinese[text], values)

/** Short parts of one sentence: "Edited 2 files, ran 1 command". */
export const sentence = (parts: string[]) => {
  const text = parts.join(language === 'en' ? ', ' : '，')
  return text.charAt(0).toUpperCase() + text.slice(1)
}
